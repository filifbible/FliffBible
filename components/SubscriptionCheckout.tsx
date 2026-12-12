import React, { useState, useEffect, useRef } from 'react';
import MercadoPagoService from '../services/mercadopagoService';
import Link from 'next/link';

interface SubscriptionCheckoutProps {
  userEmail: string;
  userId: string;
  hasTrialExpired?: boolean;
  onSuccess?: (subscription: any) => void;
  onError?: (error: string) => void;
}

export const CURRENT_TERMS_VERSION = 'v1.0-20260518';
export const CURRENT_PRIVACY_VERSION = 'v1.0-20260518';

export const SubscriptionCheckout: React.FC<SubscriptionCheckoutProps> = ({
  userEmail,
  userId,
  hasTrialExpired = false,
  onSuccess,
  onError
}) => {
  const [plans, setPlans] = useState<any>(null);
  const [selectedPlan, setSelectedPlan] = useState<string>('familia');
  const [loading, setLoading] = useState(false);
  const [bricksReady, setBricksReady] = useState(false);
  const [mp, setMp] = useState<any>(null);
  const [cardPaymentBrick, setCardPaymentBrick] = useState<any>(null);
  const [checkoutError, setCheckoutError] = useState<string>('');

  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  
  const termsAcceptedRef = useRef(termsAccepted);
  const privacyAcceptedRef = useRef(privacyAccepted);

  useEffect(() => {
    termsAcceptedRef.current = termsAccepted;
  }, [termsAccepted]);

  useEffect(() => {
    privacyAcceptedRef.current = privacyAccepted;
  }, [privacyAccepted]);

  const PUBLIC_KEY = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY;

  // Carregar SDK do Mercado Pago
  useEffect(() => {
    const loadMercadoPagoSDK = () => {
      if (document.getElementById('mercadopago-sdk')) {
        initializeBricks();
        return;
      }

      const script = document.createElement('script');
      script.id = 'mercadopago-sdk';
      script.src = 'https://sdk.mercadopago.com/js/v2';
      script.async = true;
      script.onload = () => initializeBricks();
      document.body.appendChild(script);
    };

    const initializeBricks = () => {
      // @ts-ignore
      if (typeof window.MercadoPago !== 'undefined') {
        // @ts-ignore
        const mpInstance = new window.MercadoPago(PUBLIC_KEY);
        setMp(mpInstance);
        console.log('✅ Mercado Pago SDK carregado');
      }
    };

    loadMercadoPagoSDK();
  }, [PUBLIC_KEY]);

  // Carregar planos
  useEffect(() => {
    loadPlans();
  }, [hasTrialExpired]);

  const loadPlans = async () => {
    try {
      const url = hasTrialExpired ? '/api/plans?direct=true' : '/api/plans';
      const response = await fetch(url);
      const data = await response.json();
      if (data.success && data.plans) {
        setPlans(data.plans);
      }
    } catch (error) {
      console.error('Erro ao carregar planos:', error);
    }
  };

  const renderCardPaymentBrick = async () => {
    if (!mp || !plans || !selectedPlan) return;

    if (cardPaymentBrick) {
      try {
        await cardPaymentBrick.unmount();
      } catch (e) {
        console.warn('Erro ao desmontar brick anterior:', e);
      }
    }

    const container = document.getElementById('cardPaymentBrick');
    if (container) {
      container.innerHTML = '';
    }

    try {
      const bricksBuilder = mp.bricks();
      const plan = plans[selectedPlan];

      const isDarkMode = typeof window !== 'undefined' && 
        (document.documentElement.classList.contains('dark') || 
         window.matchMedia('(prefers-color-scheme: dark)').matches);

      const brick = await bricksBuilder.create('cardPayment', 'cardPaymentBrick', {
        initialization: {
          amount: plan.price,
          payer: {
            email: userEmail
          }
        },
        customization: {
          visual: {
            style: {
              theme: isDarkMode ? 'dark' : 'default'
            }
          },
          paymentMethods: {
            maxInstallments: 1
          }
        },
        callbacks: {
          onReady: () => {
            setBricksReady(true);
            console.log('🧱 Card Payment Brick pronto');
          },
          onSubmit: (formData: any) => {
            setCheckoutError('');
            if (!termsAcceptedRef.current || !privacyAcceptedRef.current) {
              setCheckoutError('Você precisa aceitar os Termos de Uso e a Política de Privacidade para prosseguir com a assinatura.');
              return Promise.reject(new Error('Termos não aceitos'));
            }
            return new Promise<void>(async (resolve, reject) => {
              try {
                await handleSubmit(formData);
                resolve();
              } catch (err: any) {
                // Ao dar reject(), o Brick destrava o botão "Pagar" imediatamente!
                reject(err);
              }
            });
          },
          onError: (error: any) => {
            console.error('Erro no Brick:', error);
            if (error?.message !== 'Termos não aceitos') {
              onError?.('Erro ao processar cartão');
            }
          }
        }
      });

      setCardPaymentBrick(brick);
    } catch (error) {
      console.error('Erro ao criar Card Payment Brick:', error);
    }
  };

  const handleSubmit = async (formData: any) => {
    setLoading(true);

    try {
      const cardTokenId = formData.token;
      
      if (!cardTokenId) {
        throw new Error('Token do cartão não gerado');
      }

      const result = await MercadoPagoService.createSubscription({
        planId: plans[selectedPlan].id,
        cardTokenId: cardTokenId,
        userEmail: userEmail,
        userId: userId,
        termsAcceptedVersion: termsAcceptedRef.current ? CURRENT_TERMS_VERSION : undefined,
        privacyAcceptedVersion: privacyAcceptedRef.current ? CURRENT_PRIVACY_VERSION : undefined
      });

      if (result.success && result.subscription) {
        console.log('✅ Assinatura criada:', result.subscription);
        onSuccess?.(result.subscription);
      } else {
        throw new Error(result.error || 'Erro ao criar assinatura');
      }
    } catch (error: any) {
      console.error('❌ Erro ao processar assinatura:', error);
      setCheckoutError(error.message || 'Erro ao processar pagamento');
      onError?.(error.message || 'Erro ao processar pagamento');
      throw error;
    } finally {
      setLoading(false);
    }
  };

  // Atualizar brick quando plano mudar
  useEffect(() => {
    if (mp && plans && selectedPlan) {
      renderCardPaymentBrick();
    }
  }, [selectedPlan, mp, plans]);

  if (!plans) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 py-12 px-4 sm:px-6 lg:px-8 transition-colors">
      <div className="max-w-4xl mx-auto">

        {/* Banner Informativo de acordo com o status */}
        {hasTrialExpired ? (
          <div className="mb-8 p-6 bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-800 rounded-3xl shadow-sm flex items-start gap-4">
            <span className="text-3xl">⏰</span>
            <div>
              <h2 className="text-xl font-black text-amber-900 dark:text-amber-200">
                Seu período de 2 dias de teste gratuito expirou
              </h2>
              <p className="text-sm text-amber-700 dark:text-amber-300/80 mt-1">
                Para continuar acessando seus devocionais, perfis e recursos exclusivos, escolha o melhor plano abaixo para reativar sua assinatura.
              </p>
            </div>
          </div>
        ) : (
          <div className="text-center mb-10">
            <h1 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white">
              Escolha seu Plano
            </h1>
            <p className="text-gray-600 dark:text-gray-400 mt-2">
              Acesso ilimitado a toda a plataforma e atividades para toda a família.
            </p>
          </div>
        )}

        {/* Seleção de Planos */}
        <div className="grid md:grid-cols-3 gap-6 mb-8">
          {Object.entries(plans).map(([planId, plan]: [string, any]) => {
            const isSelected = selectedPlan === planId;
            return (
              <div
                key={planId}
                onClick={() => setSelectedPlan(planId)}
                className={`p-6 rounded-3xl border-2 cursor-pointer transition-all relative flex flex-col justify-between ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 shadow-lg dark:shadow-indigo-950/50 scale-[1.02]'
                    : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-gray-300 dark:hover:border-gray-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                      {plan.name}
                    </h3>
                    {!hasTrialExpired ? (
                      <span className="px-2 py-0.5 bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 text-[10px] font-bold rounded-full">
                        🎁 2 dias grátis
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold rounded-full">
                        Imediato
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline mb-3">
                    <span className="text-3xl font-black text-indigo-600 dark:text-indigo-400">
                      R$ {plan.price.toFixed(2)}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400 ml-1.5">
                      /mês
                    </span>
                  </div>

                  {plan.maxProfiles && (
                    <span className="inline-block px-2.5 py-0.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-xs font-semibold rounded-lg mb-3">
                      👤 {plan.maxProfiles === 1 ? '1 Perfil' : `Até ${plan.maxProfiles} Perfis`}
                    </span>
                  )}

                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                    {plan.description || 'Cobrança recorrente mensal'}
                  </p>
                </div>

                <div className="flex items-center gap-2 mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                    isSelected ? 'border-indigo-600 bg-indigo-600' : 'border-gray-300 dark:border-gray-600'
                  }`}>
                    {isSelected && <div className="w-2 h-2 bg-white rounded-full" />}
                  </div>
                  <span className={`text-xs font-bold ${
                    isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-500 dark:text-gray-400'
                  }`}>
                    {isSelected ? 'Selecionado' : 'Selecionar'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Card Payment Brick */}
        <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-xl border border-gray-200 dark:border-gray-800 p-6 sm:p-8">
          <h3 className="text-xl font-bold mb-6 text-gray-900 dark:text-white flex items-center gap-2">
            <span>💳</span> Dados do Pagamento
          </h3>
          
          {/* Checkboxes de Aceite */}
          <div className="mb-6 space-y-3 bg-gray-50 dark:bg-gray-800/50 p-4 rounded-2xl border border-gray-200 dark:border-gray-700/60">
            <label className="flex items-start gap-3 cursor-pointer group">
              <div className="flex-shrink-0 mt-0.5">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="w-5 h-5 rounded-md border-2 border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 transition-all cursor-pointer"
                />
              </div>
              <span className="text-sm text-gray-600 dark:text-gray-300 leading-tight">
                Eu li e concordo com os{' '}
                <Link href="/termos-de-uso" target="_blank" className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline">
                  Termos de Uso
                </Link>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer group">
              <div className="flex-shrink-0 mt-0.5">
                <input
                  type="checkbox"
                  checked={privacyAccepted}
                  onChange={(e) => setPrivacyAccepted(e.target.checked)}
                  className="w-5 h-5 rounded-md border-2 border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 transition-all cursor-pointer"
                />
              </div>
              <span className="text-sm text-gray-600 dark:text-gray-300 leading-tight">
                Eu li e concordo com a{' '}
                <Link href="/politica-de-privacidade" target="_blank" className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline">
                  Política de Privacidade
                </Link>
              </span>
            </label>
          </div>

          {checkoutError && (
            <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-300 text-sm font-bold rounded-2xl border border-red-200 dark:border-red-900/30 flex items-center gap-2">
              <span>⚠️</span> {checkoutError}
            </div>
          )}

          <div id="cardPaymentBrick" className="min-h-[250px]"></div>

          {loading && (
            <div className="mt-6 flex items-center justify-center p-4 bg-indigo-50 dark:bg-indigo-950/30 rounded-2xl">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600 mr-3"></div>
              <span className="text-sm font-bold text-indigo-700 dark:text-indigo-300">Processando sua assinatura...</span>
            </div>
          )}
        </div>

        {/* Informações de Rodapé */}
        <div className="mt-6 p-6 bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm text-sm text-gray-600 dark:text-gray-400 space-y-2">
          <p className="flex items-center gap-2">
            <span>🔒</span> Pagamento 100% seguro processado pelo <strong>Mercado Pago</strong>.
          </p>
          {!hasTrialExpired ? (
            <p className="flex items-center gap-2 text-green-600 dark:text-green-400 font-semibold">
              <span>🎁</span> 2 dias de teste gratuito — cobrança apenas a partir do 3º dia.
            </p>
          ) : (
            <p className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-semibold">
              <span>⚡</span> Liberação imediata de acesso após a confirmação do pagamento.
            </p>
          )}
          <p className="flex items-center gap-2">
            <span>✔️</span> Renovação automática — cancele facilmente quando quiser no seu painel.
          </p>
        </div>

      </div>
    </div>
  );
};

export default SubscriptionCheckout;
