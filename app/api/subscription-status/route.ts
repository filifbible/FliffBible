import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth-guard';
import { supabaseAdmin } from '@/lib/supabase';
import { preApproval, PLAN_EXTERNAL_REFS, PLAN_DIRECT_EXTERNAL_REFS, PLAN_METADATA } from '@/lib/mercadopago';

/**
 * GET /api/subscription-status?userId=<uuid>
 * Retorna o status de assinatura e o limite de perfis do usuário autenticado.
 */
export async function GET(req: NextRequest) {
  // Auth obrigatório
  const userOrError = await requireAuth(req);
  if (userOrError instanceof NextResponse) return userOrError;

  const userId = req.nextUrl.searchParams.get('userId') ?? userOrError.id;

  // Segurança: usuário só pode consultar o próprio status (a menos que seja admin)
  if (userId !== userOrError.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const { data: account, error } = await supabaseAdmin
      .from('accounts')
      .select('is_premium, subscription_id, subscription_status, trial_end_date')
      .eq('id', userId)
      .single();

    if (error || !account) {
      return NextResponse.json({ isActive: false, status: 'inactive', maxProfiles: 1 });
    }

    // Verifica trial
    const trialValid = account.trial_end_date
      ? new Date(account.trial_end_date) > new Date()
      : false;

    let mpStatus = account.subscription_status ?? (account.is_premium ? 'authorized' : 'inactive');
    let planKey: 'essencial' | 'duo' | 'familia' = 'familia'; // Default para trial/básico
    let maxProfiles = 4;
    let nextPaymentDate: string | null = null;
    let dateCreated: string | null = null;

    if (account.subscription_id) {
      try {
        const mpData = await preApproval.get({ id: account.subscription_id });
        mpStatus = mpData.status ?? mpStatus;
        nextPaymentDate = (mpData as any).next_payment_date ?? (mpData as any).auto_recurring?.end_date ?? null;
        dateCreated = (mpData as any).date_created ?? null;

        // Identifica o plano pela razão ou external reference
        const reason = ((mpData.reason || '') + ' ' + ((mpData as any).external_reference || '')).toLowerCase();
        if (reason.includes('essencial')) {
          planKey = 'essencial';
          maxProfiles = 1;
        } else if (reason.includes('duo')) {
          planKey = 'duo';
          maxProfiles = 2;
        } else if (reason.includes('família') || reason.includes('familia')) {
          planKey = 'familia';
          maxProfiles = 4;
        }

        // Sincroniza Supabase se o status mudou
        if (mpStatus !== account.subscription_status) {
          await supabaseAdmin
            .from('accounts')
            .update({ subscription_status: mpStatus })
            .eq('id', userId);
        }
      } catch (mpErr) {
        // Usa fallback do banco local
      }
    }

    const planMeta = PLAN_METADATA[planKey];

    return NextResponse.json({
      isActive:        account.is_premium || trialValid,
      isPremium:       !!account.is_premium,
      hasTrialExpired: !!account.trial_end_date && !trialValid,
      status:          mpStatus,
      trialValid,
      trialEndDate:    account.trial_end_date,
      planKey,
      planName:        planMeta.name,
      planPrice:       planMeta.price,
      planDescription: planMeta.description,
      maxProfiles,
      subscriptionId:  account.subscription_id,
      nextPaymentDate,
      dateCreated,
    });

  } catch (err) {
    console.error('❌ /api/subscription-status error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
