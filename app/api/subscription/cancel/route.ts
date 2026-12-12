import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || !body.user_id) {
      return NextResponse.json({ error: 'Faltando user_id' }, { status: 400 });
    }

    const { user_id } = body;

    // 1. Busca a assinatura do usuário no Supabase
    const { data: account, error: accountError } = await supabaseAdmin
      .from('accounts')
      .select('subscription_id, subscription_status, is_premium, trial_end_date')
      .eq('id', user_id)
      .single();

    if (accountError || !account) {
      return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
    }

    // 2. Se houver subscription_id vinculado ao Mercado Pago, solicita o cancelamento lá
    if (account.subscription_id && process.env.MP_ACCESS_TOKEN) {
      try {
        const response = await fetch(`https://api.mercadopago.com/preapproval/${account.subscription_id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.MP_ACCESS_TOKEN}`,
          },
          body: JSON.stringify({ status: 'cancelled' }),
        });

        const mpData = await response.json().catch(() => ({}));

        if (!response.ok && mpData?.status !== 'cancelled') {
          console.warn('Aviso ao cancelar no Mercado Pago:', mpData);
        }
      } catch (mpErr) {
        console.warn('Falha de rede ao comunicar com Mercado Pago no cancelamento:', mpErr);
      }
    }

    // 3. Atualiza o banco de dados
    // Mantemos is_premium = true até o ciclo acabar
    const { error: updateError } = await supabaseAdmin
      .from('accounts')
      .update({
        subscription_status: 'cancelled',
      })
      .eq('id', user_id);

    if (updateError) {
      console.error('Erro ao atualizar Supabase:', updateError);
      return NextResponse.json({ error: 'Erro ao atualizar status no banco de dados' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Assinatura cancelada com sucesso' });
  } catch (error: any) {
    console.error('Erro interno ao cancelar assinatura:', error);
    return NextResponse.json({ error: 'Erro interno do servidor', details: error.message }, { status: 500 });
  }
}
