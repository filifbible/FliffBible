import { NextRequest, NextResponse } from 'next/server';
import { preApprovalPlan, PLAN_EXTERNAL_REFS, PLAN_METADATA } from '@/lib/mercadopago';

/**
 * GET /api/plans
 * Retorna os planos disponíveis com IDs do Mercado Pago.
 * Busca planos existentes pelo external_reference — sem criar duplicatas.
 */
export async function GET(_req: NextRequest) {
  try {
    const existing = await preApprovalPlan.search({ options: { limit: 100 } });
    const results  = existing.results ?? [];

    const plans: Record<string, unknown> = {};

    for (const [key, ref] of Object.entries(PLAN_EXTERNAL_REFS)) {
      const planKey = key as keyof typeof PLAN_EXTERNAL_REFS;
      let found = results.find((p: any) => p.external_reference === ref);

      let planId = found?.id ?? null;

      if (!planId) {
        try {
          const newPlan = await preApprovalPlan.create({
            body: {
              reason: PLAN_METADATA[planKey].name,
              auto_recurring: {
                frequency: PLAN_METADATA[planKey].frequency === 'monthly' ? 1 : 12,
                frequency_type: 'months',
                transaction_amount: PLAN_METADATA[planKey].price,
                currency_id: 'BRL',
                free_trial: {
                  frequency: 2,
                  frequency_type: 'days'
                }
              },
              back_url: "https://google.com",
              external_reference: ref
            } as any
          });
          planId = newPlan.id ?? null;
          console.log(`✅ Plano criado no MP: ${planKey} -> ${planId}`);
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
