import { NextRequest, NextResponse } from 'next/server';
import { preApprovalPlan, PLAN_EXTERNAL_REFS, PLAN_DIRECT_EXTERNAL_REFS, PLAN_METADATA } from '@/lib/mercadopago';

/**
 * GET /api/plans?direct=true
 * Retorna os planos disponíveis com IDs do Mercado Pago.
 * Se direct=true, retorna os planos sem trial (cobrança imediata).
 */
export async function GET(req: NextRequest) {
  try {
    const isDirect = req.nextUrl.searchParams.get('direct') === 'true';
    const targetRefs = isDirect ? PLAN_DIRECT_EXTERNAL_REFS : PLAN_EXTERNAL_REFS;

    const existing = await preApprovalPlan.search({ options: { limit: 100 } });
    const results  = existing.results ?? [];

    const plans: Record<string, unknown> = {};

    for (const [key, ref] of Object.entries(targetRefs)) {
      const planKey = key as keyof typeof PLAN_METADATA;
      let found = results.find((p: any) => p.external_reference === ref && p.status === 'active');

      let planId = found?.id ?? null;

      if (!planId) {
        try {
          const autoRecurring: Record<string, any> = {
            frequency: PLAN_METADATA[planKey].frequency === 'monthly' ? 1 : 12,
            frequency_type: 'months',
            transaction_amount: PLAN_METADATA[planKey].price,
            currency_id: 'BRL',
          };

          if (!isDirect) {
            autoRecurring.free_trial = {
              frequency: 2,
              frequency_type: 'days',
            };
          }

          const newPlan = await preApprovalPlan.create({
            body: {
              reason: PLAN_METADATA[planKey].name,
              auto_recurring: autoRecurring,
              back_url: "https://google.com",
              external_reference: ref,
            } as any
          });
          planId = newPlan.id ?? null;
          console.log(`✅ Plano criado no MP: ${planKey} (direct=${isDirect}) -> ${planId}`);
        } catch (err) {
          console.error(`❌ Erro ao criar plano ${planKey}:`, err);
        }
      }

      plans[planKey] = {
        id: planId,
        ...PLAN_METADATA[planKey],
      };
    }

    return NextResponse.json({ success: true, plans });
  } catch (error) {
    console.error('❌ /api/plans error:', error);
    return NextResponse.json({ error: 'Failed to fetch plans' }, { status: 500 });
  }
}
