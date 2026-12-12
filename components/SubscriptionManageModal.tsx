import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';

interface SubscriptionManageModalProps {
  accountId?: string;
  onClose: () => void;
  onChangePlan?: (planId: 'essencial' | 'duo' | 'familia') => void;
  onStatusChange?: () => void;
}

const PLAN_DETAILS: Record<'essencial' | 'duo' | 'familia', {
  name: string;
  price: string;
  priceNumber: number;
  profilesText: string;
  description: string;
  features: string[];
}> = {
  essencial: {
    name: 'Plano Essencial',
    price: 'R$ 12,90',
    priceNumber: 12.90,
    profilesText: '1 Perfil individual',
    description: 'Ideal para uso pessoal e devocional diário.',
    features: [
      '1 Perfil individual',
      'Devocionais diários completos',
      'Missões bíblicas e desafios',
      'Voz da Fé e Leitura da Bíblia',
    ],
  },
  duo: {
    name: 'Plano Duo',
    price: 'R$ 19,90',
    priceNumber: 19.90,
    profilesText: 'Até 2 Perfis',
    description: 'Perfeito para casais ou irmãos estudarem juntos.',
    features: [
      'Até 2 Perfis independentes',
      'Tudo do plano Essencial',
      'Missões de Arte e Desenhos',
      'Histórico e conquistas separadas',
    ],
  },
  familia: {
    name: 'Plano Família',
    price: 'R$ 27,90',
    priceNumber: 27.90,
    profilesText: 'Até 4 Perfis',
    description: 'A experiência bíblica completa para toda a família.',
    features: [
      'Até 4 Perfis personalizados',
      'Crianças, Adolescentes e Adultos',
      'IA Generativa de Temas',
      'Relatórios e Rankings familiares',
    ],
  },
};

const SubscriptionManageModal: React.FC<SubscriptionManageModalProps> = ({
  accountId,
  onClose,
  onChangePlan,
  onStatusChange,
}) => {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'plans'>('overview');
  const [resolvedUserId, setResolvedUserId] = useState<string>(accountId || '');
  const [userEmail, setUserEmail] = useState<string>('');
  const [planKey, setPlanKey] = useState<'essencial' | 'duo' | 'familia'>('familia');
  const [status, setStatus] = useState<string>('inactive');
  const [isActive, setIsActive] = useState<boolean>(false);
  const [trialValid, setTrialValid] = useState<boolean>(false);
  const [trialEndDate, setTrialEndDate] = useState<string | null>(null);
  const [nextPaymentDate, setNextPaymentDate] = useState<string | null>(null);
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null);

  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [cancelResult, setCancelResult] = useState<'success' | 'error' | null>(null);
  const [cancelErrorMessage, setCancelErrorMessage] = useState<string>('');

  useEffect(() => {
    const fetchSubscriptionDetails = async () => {
      setLoading(true);
      try {
        if (!supabase) {
          setLoading(false);
          return;
        }

        const { data: { session } } = await supabase.auth.getSession();
        const uid = accountId || session?.user?.id || '';
        setResolvedUserId(uid);
        if (session?.user?.email) {
          setUserEmail(session.user.email);
        }

        if (session?.access_token) {
          const res = await fetch('/api/subscription-status', {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });

          if (res.ok) {
            const subData = await res.json();
            setIsActive(!!subData.isActive);
            setStatus(subData.status || (subData.isActive ? 'authorized' : 'inactive'));
            setPlanKey(subData.planKey || 'familia');
            setTrialValid(!!subData.trialValid);
            setTrialEndDate(subData.trialEndDate || null);
            setNextPaymentDate(subData.nextPaymentDate || null);
            setSubscriptionId(subData.subscriptionId || null);
            setLoading(false);
            return;
          }
        }

        // Fallback direto via Supabase caso a API falhe
        if (uid) {
          const { data } = await supabase
            .from('accounts')
            .select('is_premium, subscription_status, subscription_id, trial_end_date')
            .eq('id', uid)
            .single();

          if (data) {
            const isTrial = data.trial_end_date ? new Date(data.trial_end_date) > new Date() : false;
            setIsActive(!!data.is_premium || isTrial);
            setStatus(data.subscription_status || (data.is_premium ? 'authorized' : 'inactive'));
            setTrialValid(isTrial);
            setTrialEndDate(data.trial_end_date || null);
            setSubscriptionId(data.subscription_id || null);
          }
        }
      } catch (err) {
        console.error('Erro ao buscar dados da assinatura:', err);
      }
      setLoading(false);
    };

    fetchSubscriptionDetails();
  }, [accountId]);

  const handleCancelSubscription = async () => {
    if (!resolvedUserId) return;
    setIsCanceling(true);
    setCancelResult(null);
    setCancelErrorMessage('');

    try {
      const res = await fetch('/api/subscription/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: resolvedUserId }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setCancelResult('success');
        setStatus('cancelled');
        setShowCancelConfirm(false);
        if (onStatusChange) onStatusChange();
      } else {
        setCancelResult('error');
        setCancelErrorMessage(data.error || 'Não foi possível processar o cancelamento.');
      }
    } catch (err) {
      setCancelResult('error');
      setCancelErrorMessage('Erro de conexão ao tentar cancelar a assinatura.');
    }
    setIsCanceling(false);
  };

  const handleSelectNewPlan = (targetPlan: 'essencial' | 'duo' | 'familia') => {
    if (onChangePlan) {
      onClose();
      onChangePlan(targetPlan);
    } else {
      window.location.href = `/subscription?plan=${targetPlan}`;
    }
  };

  const currentPlan = PLAN_DETAILS[planKey] || PLAN_DETAILS.familia;
  const isCancelled = status === 'cancelled';

  const formatDate = (isoDate: string | null) => {
    if (!isoDate) return null;
    try {
      return new Date(isoDate).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return null;
    }
  };

  if (loading) {
    return (
      <div
        className="fixed inset-0 z-[120] bg-[#0F172A]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        onClick={onClose}
      >
        <div
          className="w-full max-w-md bg-[#F8FAFC] p-10 rounded-[2.5rem] border-[4px] border-[#0F172A] shadow-[10px_10px_0px_#0F172A] flex flex-col items-center gap-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-10 h-10 border-4 border-[#3B82F6] border-t-transparent rounded-full animate-spin"></div>
          <p className="font-black text-sm uppercase tracking-wider text-[#0F172A]">
            Carregando sua assinatura...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[120] bg-[#0F172A]/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200 font-outfit"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#F8FAFC] text-[#0F172A] rounded-[2.5rem] border-[4px] border-[#0F172A] shadow-[12px_12px_0px_#0F172A] overflow-hidden my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="bg-[#1E40AF] text-[#F8FAFC] p-6 sm:p-8 border-b-[3px] border-[#0F172A] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#3B82F6] border-2 border-[#0F172A] flex items-center justify-center text-2xl shadow-[3px_3px_0px_#0F172A]">
              💳
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-[#E2E8F0] block">
                Central do Assinante
              </span>
              <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#F8FAFC]">
                Minha Assinatura
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-11 h-11 rounded-2xl bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#0F172A] border-2 border-[#0F172A] flex items-center justify-center font-black text-xl shadow-[3px_3px_0px_#0F172A] hover:translate-x-[1px] hover:translate-y-[1px] transition-all"
            title="Fechar"
          >
            ✕
          </button>
        </div>

        {/* Menu de Abas Internas */}
        <div className="bg-[#E2E8F0] px-6 py-3 border-b-[3px] border-[#0F172A] flex gap-3">
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex-1 py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider border-2 border-[#0F172A] transition-all ${
              activeTab === 'overview'
                ? 'bg-[#3B82F6] text-[#F8FAFC] shadow-[3px_3px_0px_#0F172A]'
                : 'bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F8FAFC]/80'
            }`}
          >
            📋 Meu Plano Atual
          </button>
          <button
            onClick={() => setActiveTab('plans')}
            className={`flex-1 py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider border-2 border-[#0F172A] transition-all ${
              activeTab === 'plans'
                ? 'bg-[#3B82F6] text-[#F8FAFC] shadow-[3px_3px_0px_#0F172A]'
                : 'bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F8FAFC]/80'
            }`}
          >
            🔄 Trocar / Ver Planos
          </button>
        </div>

        {/* Conteúdo da Aba 1: Visão Geral e Cancelamento */}
        {activeTab === 'overview' && (
          <div className="p-6 sm:p-8 space-y-6">
            {userEmail && (
              <div className="flex items-center justify-between bg-[#E2E8F0] px-4 py-2.5 rounded-xl border-2 border-[#0F172A] text-xs font-bold">
                <span className="text-[#0F172A]/70 uppercase font-black">Conta Logada:</span>
                <span className="text-[#0F172A] font-black truncate ml-2">{userEmail}</span>
              </div>
            )}

            {!isActive && !isCancelled ? (
              <div className="bg-[#E2E8F0] rounded-3xl p-6 border-[3px] border-[#0F172A] text-center space-y-4 shadow-[5px_5px_0px_#0F172A]">
                <span className="text-4xl block">📖</span>
                <h3 className="text-xl font-black uppercase text-[#0F172A]">
                  Nenhuma Assinatura Ativa
                </h3>
                <p className="text-sm font-semibold text-[#0F172A]/75">
                  Você ainda não possui um plano ativo vinculado à sua conta. Escolha um plano para liberar todos os recursos para sua família!
                </p>
                <button
                  onClick={() => setActiveTab('plans')}
                  className="w-full py-4 rounded-2xl bg-[#3B82F6] hover:bg-[#1E40AF] text-[#F8FAFC] font-black uppercase tracking-wider text-sm border-2 border-[#0F172A] shadow-[4px_4px_0px_#0F172A] transition-all"
                >
                  Escolher um Plano Agora →
                </button>
              </div>
            ) : (
              <>
                {/* Card do Plano Atual */}
                <div className="bg-[#E2E8F0] rounded-3xl p-6 border-[3px] border-[#0F172A] shadow-[6px_6px_0px_#0F172A] space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b-2 border-[#0F172A]/15">
                    <div>
                      <span className="text-[11px] font-black uppercase tracking-widest text-[#1E40AF] block mb-1">
                        Assinatura Vinculada
                      </span>
                      <h3 className="text-2xl sm:text-3xl font-black uppercase text-[#0F172A]">
                        {currentPlan.name}
                      </h3>
                      <p className="text-xs font-bold text-[#0F172A]/70 mt-0.5">
                        {currentPlan.description}
                      </p>
                    </div>

                    {/* Badge de Status */}
                    <span
                      className={`px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider border-2 border-[#0F172A] shadow-[2px_2px_0px_#0F172A] ${
                        isCancelled
                          ? 'bg-red-500 text-[#F8FAFC]'
                          : trialValid
                          ? 'bg-[#1E40AF] text-[#F8FAFC]'
                          : 'bg-[#3B82F6] text-[#F8FAFC]'
                      }`}
                    >
                      {isCancelled
                        ? '⚠️ Cancelada'
                        : trialValid
                        ? '🎁 Período de Teste'
                        : '✓ Ativa'}
                    </span>
                  </div>

                  {/* Informações Financeiras e Limite */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#F8FAFC] p-3.5 rounded-2xl border-2 border-[#0F172A]">
                      <span className="text-[10px] font-black uppercase text-[#0F172A]/60 block">
                        Valor Mensal
                      </span>
                      <span className="text-xl font-black text-[#1E40AF]">
                        {currentPlan.price}
                        <span className="text-xs text-[#0F172A]/60 font-bold">/mês</span>
                      </span>
                    </div>
                    <div className="bg-[#F8FAFC] p-3.5 rounded-2xl border-2 border-[#0F172A]">
                      <span className="text-[10px] font-black uppercase text-[#0F172A]/60 block">
                        Capacidade
                      </span>
                      <span className="text-base font-black text-[#0F172A]">
                        👨‍👩‍👧‍👦 {currentPlan.profilesText}
                      </span>
                    </div>
                  </div>

                  {/* Datas de Renovação / Trial */}
                  {(formatDate(nextPaymentDate) || formatDate(trialEndDate)) && (
                    <div className="bg-[#F8FAFC] px-4 py-3 rounded-2xl border-2 border-[#0F172A] flex items-center justify-between text-xs font-bold">
                      <span className="text-[#0F172A]/70 uppercase font-black">
                        {isCancelled
                          ? 'Acesso disponível até:'
                          : trialValid
                          ? 'Fim do teste grátis:'
                          : 'Próxima renovação:'}
                      </span>
                      <span className="text-[#1E40AF] font-black">
                        {formatDate(nextPaymentDate) || formatDate(trialEndDate)}
                      </span>
                    </div>
                  )}

                  {/* Benefícios Ativos */}
                  <div>
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#0F172A]/70 block mb-2.5">
                      Benefícios liberados no seu plano:
                    </span>
                    <ul className="grid sm:grid-cols-2 gap-2">
                      {currentPlan.features.map((feat, idx) => (
                        <li
                          key={idx}
                          className="flex items-center gap-2 text-xs font-bold text-[#0F172A] bg-[#F8FAFC] px-3 py-2 rounded-xl border border-[#0F172A]/20"
                        >
                          <span className="w-4 h-4 rounded-full bg-[#3B82F6] text-[#F8FAFC] flex items-center justify-center text-[10px] font-black shrink-0">
                            ✓
                          </span>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Mensagem de Sucesso ao Cancelar */}
                {cancelResult === 'success' && (
                  <div className="bg-[#E2E8F0] border-[3px] border-[#0F172A] p-4 rounded-2xl text-center shadow-[4px_4px_0px_#0F172A]">
                    <p className="font-black text-sm text-[#0F172A] uppercase mb-1">
                      ✅ Assinatura Cancelada com Sucesso
                    </p>
                    <p className="text-xs font-bold text-[#0F172A]/80">
                      Nenhuma nova cobrança será realizada. Seu acesso continua liberado até o encerramento do ciclo atual.
                    </p>
                  </div>
                )}

                {/* Estado Cancelado vs Botões de Gerenciamento */}
                {isCancelled ? (
                  <div className="space-y-4">
                    <div className="bg-[#E2E8F0] border-2 border-[#0F172A] p-4 rounded-2xl text-center">
                      <p className="text-[#0F172A] text-xs font-bold">
                        Sua assinatura está cancelada e não será renovada automaticamente. Você pode reativar ou escolher um novo plano a qualquer momento.
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveTab('plans')}
                      className="w-full py-4 rounded-2xl bg-[#3B82F6] hover:bg-[#1E40AF] text-[#F8FAFC] font-black uppercase tracking-wider text-sm border-2 border-[#0F172A] shadow-[4px_4px_0px_#0F172A] transition-all"
                    >
                      🔄 Reativar / Escolher Novo Plano
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 pt-2">
                    {!showCancelConfirm ? (
                      <div className="flex flex-col sm:flex-row gap-3">
                        <button
                          onClick={() => setActiveTab('plans')}
                          className="flex-1 py-3.5 px-5 rounded-2xl bg-[#3B82F6] hover:bg-[#1E40AF] text-[#F8FAFC] font-black text-xs uppercase tracking-wider border-2 border-[#0F172A] shadow-[4px_4px_0px_#0F172A] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#0F172A] transition-all"
                        >
                          🔄 Alterar Meu Plano
                        </button>
                        <button
                          onClick={() => {
                            setShowCancelConfirm(true);
                            setCancelResult(null);
                          }}
                          className="flex-1 py-3.5 px-5 rounded-2xl bg-[#F8FAFC] hover:bg-red-500 text-red-600 hover:text-[#F8FAFC] font-black text-xs uppercase tracking-wider border-2 border-[#0F172A] shadow-[4px_4px_0px_#0F172A] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#0F172A] transition-all"
                        >
                          ✕ Cancelar Assinatura
                        </button>
                      </div>
                    ) : (
                      /* Caixa de Confirmação de Cancelamento */
                      <div className="bg-[#F8FAFC] border-[3px] border-[#0F172A] rounded-3xl p-5 shadow-[6px_6px_0px_#0F172A] space-y-4">
                        <div className="flex items-start gap-3">
                          <span className="text-2xl">⚠️</span>
                          <div>
                            <h4 className="font-black text-sm uppercase text-[#0F172A]">
                              Tem certeza que deseja cancelar?
                            </h4>
                            <p className="text-xs font-semibold text-[#0F172A]/75 mt-1 leading-relaxed">
                              Ao confirmar o cancelamento, as próximas cobranças mensais serão suspensas imediatamente e sua família continuará com acesso até o final do período vigente.
                            </p>
                          </div>
                        </div>

                        {cancelResult === 'error' && (
                          <p className="text-red-600 text-xs font-black text-center bg-red-50 p-2.5 rounded-xl border border-red-300">
                            ⚠️ {cancelErrorMessage || 'Erro ao tentar cancelar. Tente novamente.'}
                          </p>
                        )}

                        <div className="flex flex-col sm:flex-row gap-3">
                          <button
                            onClick={handleCancelSubscription}
                            disabled={isCanceling}
                            className="flex-1 py-3.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-[#F8FAFC] font-black text-xs uppercase tracking-wider border-2 border-[#0F172A] shadow-[3px_3px_0px_#0F172A] flex items-center justify-center gap-2 disabled:opacity-50"
                          >
                            {isCanceling ? (
                              <>
                                <div className="w-4 h-4 border-2 border-[#F8FAFC] border-t-transparent rounded-full animate-spin"></div>
                                <span>Cancelando...</span>
                              </>
                            ) : (
                              <span>Sim, Confirmar Cancelamento</span>
                            )}
                          </button>
                          <button
                            onClick={() => setShowCancelConfirm(false)}
                            disabled={isCanceling}
                            className="flex-1 py-3.5 px-4 rounded-xl bg-[#E2E8F0] hover:bg-[#3B82F6] text-[#0F172A] hover:text-[#F8FAFC] font-black text-xs uppercase tracking-wider border-2 border-[#0F172A] shadow-[3px_3px_0px_#0F172A] transition-all"
                          >
                            Manter Minha Assinatura
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Conteúdo da Aba 2: Trocar / Comparar Planos */}
        {activeTab === 'plans' && (
          <div className="p-6 sm:p-8 space-y-4">
            <p className="text-xs font-bold text-[#0F172A]/80 text-center mb-2">
              Selecione abaixo o plano desejado para alterar ou renovar sua assinatura:
            </p>

            {(['essencial', 'duo', 'familia'] as const).map((key) => {
              const p = PLAN_DETAILS[key];
              const isCurrent = isActive && !isCancelled && planKey === key;

              return (
                <div
                  key={key}
                  className={`rounded-2xl p-5 border-[3px] border-[#0F172A] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isCurrent
                      ? 'bg-[#3B82F6] text-[#F8FAFC] shadow-[6px_6px_0px_#0F172A]'
                      : 'bg-[#E2E8F0] text-[#0F172A] shadow-[4px_4px_0px_#0F172A]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="font-black text-lg uppercase">{p.name}</h4>
                      <span
                        className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border border-[#0F172A] ${
                          isCurrent
                            ? 'bg-[#0F172A] text-[#F8FAFC]'
                            : 'bg-[#F8FAFC] text-[#0F172A]'
                        }`}
                      >
                        {p.profilesText}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-[#F8FAFC] text-[#1E40AF] border border-[#0F172A]">
                          ★ Plano Atual
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs font-semibold ${
                        isCurrent ? 'text-[#F8FAFC]/90' : 'text-[#0F172A]/75'
                      }`}
                    >
                      {p.description}
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <div className="text-right">
                      <span className="text-2xl font-black">{p.price}</span>
                      <span className="text-xs font-bold opacity-75">/mês</span>
                    </div>

                    {isCurrent ? (
                      <span className="px-4 py-2 rounded-xl bg-[#0F172A]/30 border border-[#F8FAFC]/40 text-xs font-black uppercase">
                        ✓ Plano Ativo
                      </span>
                    ) : (
                      <button
                        onClick={() => handleSelectNewPlan(key)}
                        className="px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#0F172A] text-[#F8FAFC] border-2 border-[#0F172A] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0px_#0F172A] transition-all"
                      >
                        Mudar para {p.name.replace('Plano ', '')} →
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default SubscriptionManageModal;
