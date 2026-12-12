import { NextRequest, NextResponse } from 'next/server';
import { preApprovalPlan, preApproval, PLAN_EXTERNAL_REFS, PLAN_DIRECT_EXTERNAL_REFS, PLAN_METADATA } from '@/lib/mercadopago';
import { supabaseAdmin } from '@/lib/supabase';
import {
  validate,
  CreateSubscriptionNewUserSchema,
  CreateSubscriptionExistingUserSchema,
} from '@/lib/validate';
import { rateLimit, getClientIp } from '@/lib/rate-limit';
import { SubscriptionStatus } from '@/enums/subscription-status.enum';
import { CouponEntity } from '@/entities/coupon.entity';

/**
 * POST /api/subscription
 * Suporta dois fluxos:
 *  1. Novo usuário  → { userName, userEmail, userPassword, planId }
 *  2. Usuário existente → { user_id, payer_email, plan_id, card_token_id? }
 *     - Se card_token_id estiver presente, tenta criar via API direta
 *     - Se falhar ou não existir, retorna checkout_url para redirect
 */
export async function POST(req: NextRequest) {
  // ── Rate limiting ─────────────────────────────────────────────────────────
  const ip = getClientIp(req);
  if (!rateLimit(ip, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const bodyObj = body as Record<string, unknown>;

  // ── Detecta fluxo ─────────────────────────────────────────────────────────
  const isNewUser      = 'userName' in bodyObj && 'userPassword' in bodyObj;
  const isExistingUser = 'user_id' in bodyObj;

  // ══════════════════════════════════════════════════════════════════════════
  // FLUXO 1 — Novo usuário (LandingPage)
  // ══════════════════════════════════════════════════════════════════════════
  if (isNewUser) {
    const { data, error } = validate(CreateSubscriptionNewUserSchema, body);
    if (error) return error;

    const { userName, userEmail, userPassword, planId } = data;

    // Resolve o plan ID real do MP pelo external_reference
    const existing = await preApprovalPlan.search({ options: { limit: 100 } });
    const ref       = PLAN_EXTERNAL_REFS[planId];
    const mpPlan    = existing.results?.find((p: any) => p.external_reference === ref);

    if (!mpPlan?.id) {
      return NextResponse.json({ error: 'Plan not found in Mercado Pago' }, { status: 404 });
    }

    // Cria usuário no Supabase Auth
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email:         userEmail,
      password:      userPassword,
      email_confirm: true,
      user_metadata: { name: userName },
    });

    if (authError) {
      const isConflict =
        authError.message?.includes('already been registered') ||
        (authError as any).code === 'user_already_exists';

      return NextResponse.json(
        { error: isConflict ? 'Email já cadastrado' : 'Failed to create account',
          details: authError.message },
        { status: isConflict ? 409 : 500 },
      );
    }

    const userId = authData.user.id;

    // Cria entrada na tabela accounts
    await supabaseAdmin.from('accounts').insert({
      id:        userId,
      email:     userEmail,
      full_name: userName,
      is_premium: false,
    });

    // Retorna init_point do plano para o checkout MP
    const planDetails = await fetch(
      `https://api.mercadopago.com/preapproval_plan/${mpPlan.id}`,
      { headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` } },
    ).then(r => r.json());

    const checkoutUrl = `${planDetails.init_point}&payer_email=${encodeURIComponent(userEmail)}&external_reference=${userId}`;

    return NextResponse.json({
      success:      true,
      user:         { id: userId, email: userEmail, name: userName },
      checkout_url: checkoutUrl,
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // FLUXO 2 — Usuário existente (SubscriptionCheckout / CardPaymentModal)
  // ══════════════════════════════════════════════════════════════════════════
  if (isExistingUser) {
    const { data, error } = validate(CreateSubscriptionExistingUserSchema, body);
    if (error) return error;

    const { user_id, payer_email, plan_id, card_token_id, payment_method_id, couponCode, terms_accepted_version, privacy_accepted_version } = data;

    // Regra de negócio: não permite assinatura duplicada
    const { data: existing2 } = await supabaseAdmin
      .from('accounts')
      .select('is_premium, subscription_status, trial_end_date')
      .eq('id', user_id)
      .single();

    if (existing2?.is_premium && existing2?.subscription_status === SubscriptionStatus.AUTHORIZED) {
      return NextResponse.json({ error: 'Subscription already active' }, { status: 409 });
    }

    // Identificar o preço original do plano e a key
    const existing = await preApprovalPlan.search({ options: { limit: 100 } });
    const mpPlan = existing.results?.find((p: any) => p.id === plan_id);
    
    if (!mpPlan) {
      return NextResponse.json({ error: 'Plan not found in Mercado Pago' }, { status: 404 });
    }

    const extRef = (mpPlan as any).external_reference;
    const planKey = (Object.keys(PLAN_EXTERNAL_REFS).find(
      k => PLAN_EXTERNAL_REFS[k as keyof typeof PLAN_EXTERNAL_REFS] === extRef
    ) || Object.keys(PLAN_DIRECT_EXTERNAL_REFS).find(
      k => PLAN_DIRECT_EXTERNAL_REFS[k as keyof typeof PLAN_DIRECT_EXTERNAL_REFS] === extRef
    )) as keyof typeof PLAN_EXTERNAL_REFS | undefined;

    let planPrice = 0;
    if (planKey) {
      planPrice = PLAN_METADATA[planKey].price;
    } else {
      planPrice = mpPlan.auto_recurring?.transaction_amount || 0;
    }

    // Verificar Cupom (regras de domínio via CouponEntity)
    let discountPercent = 0;
    let validCouponId = null;

    if (couponCode) {
      const { data: couponData } = await supabaseAdmin
        .from('coupons')
        .select('*')
        .eq('code', couponCode.toUpperCase())
        .single();

      if (!couponData) {
        return NextResponse.json({ error: 'Cupom não encontrado' }, { status: 400 });
      }

      const couponEntity = new CouponEntity(
        couponData.id,
        couponData.code,
        couponData.discount_percent,
        couponData.max_uses,
        couponData.times_used,
        couponData.active,
        couponData.created_by
      );

      if (!couponEntity.canBeUsed()) {
        return NextResponse.json({ error: 'Cupom inválido ou expirado' }, { status: 400 });
      }

      discountPercent = couponEntity.discountPercent;
      validCouponId = couponEntity.id;
    }

    // Verifica se o usuário já teve trial alguma vez (se sim, cobrança imediata sem novo trial)
    const hasAlreadyUsedTrial = !!existing2?.trial_end_date;
    const trialEndDate = hasAlreadyUsedTrial ? null : new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    let trialEnd = trialEndDate ? trialEndDate.toISOString() : null;
    let couponPendingFullPrice: number | null = null;

    const mpAccessToken = process.env.MP_ACCESS_TOKEN!;
    const backUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

    // ── TENTATIVA 1: Criar assinatura com card_token_id (API direta) ──────
    if (card_token_id) {
      try {
        const subscriptionBody: Record<string, any> = {
          reason:              'Filif Bible+ Subscription',
          external_reference:  user_id,
          payer_email,
          card_token_id,
          back_url:            backUrl,
          status:              'authorized',
        };

        if (validCouponId && discountPercent > 0) {
          const couponForCalc = new CouponEntity('', '', discountPercent, 0, 0, true);
          const discountedAmount = couponForCalc.applyDiscount(planPrice);
          subscriptionBody.auto_recurring = {
            frequency:          1,
            frequency_type:     'months',
            transaction_amount: discountedAmount,
            currency_id:        'BRL',
            ...(trialEnd ? { start_date: trialEnd } : {}),
          };
          couponPendingFullPrice = planPrice;
        } else if (hasAlreadyUsedTrial && planKey) {
          // Usuário já usou trial: usar plano de cobrança imediata no MP
          const directRef = PLAN_DIRECT_EXTERNAL_REFS[planKey];
          const directMpPlan = existing.results?.find((p: any) => p.external_reference === directRef && p.status === 'active');
          if (directMpPlan?.id) {
            subscriptionBody.preapproval_plan_id = directMpPlan.id;
          } else {
            subscriptionBody.preapproval_plan_id = plan_id;
          }
        } else {
          subscriptionBody.preapproval_plan_id = plan_id;
        }

        console.log('📤 Tentando criar assinatura com card_token_id...');
        const res = await fetch('https://api.mercadopago.com/preapproval', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${mpAccessToken}`,
          },
          body: JSON.stringify(subscriptionBody),
        });
        const response = await res.json();

        if (res.ok && response.id) {
          console.log('✅ Assinatura criada com card_token_id:', response.id);

          // Incrementa cupom se aplicável
          if (validCouponId) {
            const { data: cData } = await supabaseAdmin
              .from('coupons').select('times_used').eq('id', validCouponId).single();
            if (cData) {
              await supabaseAdmin.from('coupons')
                .update({ times_used: cData.times_used + 1 }).eq('id', validCouponId);
              await supabaseAdmin.from('coupon_uses').insert({
                coupon_id: validCouponId,
                user_id: user_id
              });
            }
          }

          // Atualiza Supabase
          const { error: upErr } = await supabaseAdmin
            .from('accounts')
            .update({
              is_premium:                  true,
              subscription_id:             response.id,
              trial_end_date:              hasAlreadyUsedTrial ? existing2?.trial_end_date : trialEnd,
              subscription_status:         response.status ?? SubscriptionStatus.AUTHORIZED,
              coupon_pending_full_price:   couponPendingFullPrice,
            })
            .eq('id', user_id);

          if (upErr) {
            console.error('❌ Erro ao atualizar account no Supabase:', upErr);
            await supabaseAdmin.from('accounts').insert({
              id:                          user_id,
              email:                       payer_email,
              is_premium:                  true,
              subscription_id:             response.id,
              trial_end_date:              hasAlreadyUsedTrial ? existing2?.trial_end_date : trialEnd,
              subscription_status:         response.status ?? SubscriptionStatus.AUTHORIZED,
              coupon_pending_full_price:   couponPendingFullPrice,
            });
          }

          return NextResponse.json({
            success:      true,
            subscription: { id: response.id, status: response.status },
          });
        }

        // Se o card_token_id falhou no MP, nós NÃO vamos para o fallback de redirect,
        // vamos retornar o erro exato e amigável para o frontend mostrar no próprio checkout.
        console.error('❌ Falha ao processar assinatura com card_token_id:', response);

        let userFriendlyMessage = response.message || 'Falha no processamento do pagamento';
        const rawMsg = (response.message || '') + (response.cause ? JSON.stringify(response.cause) : '');

        if (rawMsg.includes('CC_VAL_433') || rawMsg.includes('insufficient_amount') || rawMsg.includes('insufficient_funds')) {
          userFriendlyMessage = 'Cartão recusado: saldo ou limite insuficiente. Por favor, tente com outro cartão.';
        } else if (rawMsg.includes('cc_rejected_high_risk')) {
          userFriendlyMessage = 'Pagamento recusado por segurança pelo banco ou emissor. Tente com outro cartão.';
        } else if (rawMsg.includes('cc_rejected_bad_filled_security_code')) {
          userFriendlyMessage = 'Código de segurança (CVV) inválido.';
        } else if (rawMsg.includes('cc_rejected_bad_filled_date')) {
          userFriendlyMessage = 'Data de validade do cartão incorreta.';
        } else if (rawMsg.includes('cc_rejected_bad_filled_other')) {
          userFriendlyMessage = 'Dados do cartão incorretos. Verifique os dados digitados.';
        }

        return NextResponse.json(
          { 
            error: userFriendlyMessage, 
            details: userFriendlyMessage,
            code: response.code || 'rejected',
            raw: response.message
          },
          { status: 400 }
        );
      } catch (err: any) {
        console.error('❌ Exceção ao processar assinatura com card_token_id:', err);
        return NextResponse.json(
          { error: 'Erro de conexão com Mercado Pago', details: err.message },
          { status: 500 }
        );
      }
    }

    // ── FALLBACK: Redireciona para checkout do Mercado Pago ─────────────────
    // Retorna o init_point do plano para o usuário pagar na página do MP.
    // O webhook confirmará a assinatura.
    console.log('🔄 Usando fluxo de checkout redirect (sem card_token_id)');

    try {
      const planDetailsRes = await fetch(
        `https://api.mercadopago.com/preapproval_plan/${plan_id}`,
        { headers: { Authorization: `Bearer ${mpAccessToken}` } }
      );
      const planDetails = await planDetailsRes.json();

      if (!planDetailsRes.ok || !planDetails.init_point) {
        console.error('❌ Falha ao buscar init_point do plano:', planDetails);
        return NextResponse.json(
          { error: 'Falha ao gerar link de pagamento', details: planDetails.message || JSON.stringify(planDetails) },
          { status: 400 }
        );
      }

      const checkoutUrl = `${planDetails.init_point}&payer_email=${encodeURIComponent(payer_email)}&external_reference=${user_id}`;
      console.log('✅ Checkout URL gerado:', checkoutUrl);

      // Salva subscription status pendente no Supabase
      const { error: upErr } = await supabaseAdmin
        .from('accounts')
        .update({
          subscription_status: 'pending',
          trial_end_date:      trialEnd,
        })
        .eq('id', user_id);

      if (upErr) {
        console.error('❌ Erro no fallback account update:', upErr);
        await supabaseAdmin.from('accounts').insert({
          id:                          user_id,
          email:                       payer_email,
          is_premium:                  false,
          subscription_status:         'pending',
          trial_end_date:              trialEnd,
        });
      }

      // Incrementa cupom se aplicável
      if (validCouponId) {
        const { data: cData } = await supabaseAdmin
          .from('coupons').select('times_used').eq('id', validCouponId).single();
        if (cData) {
          await supabaseAdmin.from('coupons')
            .update({ times_used: cData.times_used + 1 }).eq('id', validCouponId);
          await supabaseAdmin.from('coupon_uses').insert({
            coupon_id: validCouponId,
            user_id: user_id
          });
        }
      }

      return NextResponse.json({
        success:      true,
        checkout_url: checkoutUrl,
        subscription: { id: 'pending_checkout', status: 'pending' },
      });

    } catch (fallbackErr: any) {
      console.error('❌ Erro no fallback de checkout redirect:', fallbackErr);
      return NextResponse.json(
        { error: 'Falha no processamento do pagamento', details: fallbackErr.message },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ error: 'Invalid request format' }, { status: 400 });
}
