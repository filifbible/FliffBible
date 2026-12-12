import React, { useState, useEffect, useRef } from 'react';
import { AuthService } from '../services/authService';
import Link from 'next/link';

export const CURRENT_TERMS_VERSION = 'v1.0-20260518';
export const CURRENT_PRIVACY_VERSION = 'v1.0-20260518';

interface CardPaymentModalProps {
    planId: 'essencial' | 'duo' | 'familia';
    planName: string;
    planPrice: number;
    onSuccess: (result: any) => void;
    onCancel: () => void;
    onError: (error: string) => void;
}

declare global {
    interface Window {
        MercadoPago: any;
    }
}

export const CardPaymentModal: React.FC<CardPaymentModalProps> = ({
    planId,
    planName,
    planPrice,
    onSuccess,
    onCancel,
    onError
}) => {
    const [mp, setMp] = useState<any>(null);
    const [loading, setLoading] = useState(false);
    const [userEmail, setUserEmail] = useState('');
    const [userName, setUserName] = useState('');
    const [userPassword, setUserPassword] = useState('');
    const [showCardForm, setShowCardForm] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
    const [couponCode, setCouponCode] = useState('');
    const [subscriptionData, setSubscriptionData] = useState<any>(null);
    const [accountError, setAccountError] = useState('');
    const [cardError, setCardError] = useState('');
    const [createdUserId, setCreatedUserId] = useState<string | null>(null);
    const [planMPId, setPlanMPId] = useState<string | null>(null);
    const createdUserIdRef = useRef<string | null>(null);
    const lastRegisteredEmail = useRef<string | null>(null);

    // Card form fields
    const [cardNumber, setCardNumber] = useState('');
    const [cardExpMonth, setCardExpMonth] = useState('');
    const [cardExpYear, setCardExpYear] = useState('');
    const [cardCvv, setCardCvv] = useState('');
    const [cardholderName, setCardholderName] = useState('');
    const [docType, setDocType] = useState('CPF');
    const [docNumber, setDocNumber] = useState('');
    const [cardBrand, setCardBrand] = useState<string>('');
    const [termsAccepted, setTermsAccepted] = useState(false);
    const [privacyAccepted, setPrivacyAccepted] = useState(false);

    const PUBLIC_KEY = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY;
    const API_URL = process.env.NEXT_PUBLIC_APP_URL || '';

    useEffect(() => {
        loadMercadoPagoSDK();
        loadPlanId();
    }, []);

    // Detecta bandeira do cartão de forma reativa enquanto o usuário digita
    useEffect(() => {
        const bin = cardNumber.replace(/\s/g, '').substring(0, 6);
        if (bin.length < 6 || !mp) {
            setCardBrand('');
            return;
        }
        
        // Usa a função nativa do SDK para adivinhar a bandeira, muito mais seguro que a API crua
        mp.getPaymentMethods({ bin })
            .then((data: any) => {
                if (data.results && data.results.length > 0 && data.results[0].id) {
                    setCardBrand(data.results[0].id);
                    console.log('💳 Bandeira adivinhada pelo SDK:', data.results[0].id);
                }
            })
            .catch((err: any) => {
                console.warn('⚠️ Falha ao adivinhar bandeira pelo SDK:', err);
            });
    }, [cardNumber, mp]);

    // Busca o ID real do plano no backend (evita IDs hardcoded desatualizados)
    const loadPlanId = async () => {
        try {
            const res = await fetch(`/api/plans`);
            const data = await res.json();
            if (data.success && data.plans?.[planId]?.id) {
                setPlanMPId(data.plans[planId].id);
                console.log(`✅ Plan ID carregado do backend: ${data.plans[planId].id}`);
            } else {
                console.error('❌ Plano não encontrado na resposta do backend:', data);
            }
        } catch (err) {
            console.error('❌ Erro ao buscar planos do backend:', err);
        }
    };

    const loadMercadoPagoSDK = () => {
        if (document.getElementById('mercadopago-sdk')) {
            initializeMercadoPago();
            return;
        }

        const script = document.createElement('script');
        script.id = 'mercadopago-sdk';
        script.src = 'https://sdk.mercadopago.com/js/v2';
        script.async = true;
        script.onload = () => initializeMercadoPago();
        document.body.appendChild(script);
    };

    const initializeMercadoPago = () => {
        if (typeof window.MercadoPago !== 'undefined' && PUBLIC_KEY) {
            console.log('🔑 Inicializando MP com Public Key:', PUBLIC_KEY);
            const mpInstance = new window.MercadoPago(PUBLIC_KEY);
            setMp(mpInstance);
            console.log('✅ Mercado Pago SDK carregado');
        }
    };

    const handleCardSubmit = async () => {
        if (!mp) {
            setCardError('SDK do Mercado Pago não carregado. Recarregue a página.');
            return;
        }

        if (!cardNumber || !cardExpMonth || !cardExpYear || !cardCvv || !cardholderName || !docNumber) {
            setCardError('Por favor, preencha todos os campos do cartão.');
            return;
        }

        if (!planMPId) {
            setCardError('ID do plano ainda não carregado. Aguarde e tente novamente.');
            return;
        }

        if (!termsAccepted || !privacyAccepted) {
            setCardError('Você precisa aceitar os Termos de Uso e a Política de Privacidade.');
            return;
        }

        setLoading(true);
        setCardError('');

        try {
            // Detecta a bandeira do cartão pelo BIN (primeiros 6 dígitos)
            const bin = cardNumber.replace(/\s/g, '').substring(0, 6);
            let detectedBrand = cardBrand;
            if (bin.length === 6) {
                try {
                    const pmData = await mp.getPaymentMethods({ bin });
                    if (pmData.results && pmData.results.length > 0 && pmData.results[0].id) {
                        detectedBrand = pmData.results[0].id;
                        setCardBrand(detectedBrand);
                        console.log('💳 Bandeira adivinhada pelo SDK (fallback):', detectedBrand);
                    }
                } catch (binErr) {
                    console.warn('⚠️ Não foi possível detectar bandeira pelo BIN:', binErr);
                }
            }

            // Gera token via createCardToken (compatível com assinaturas)
            const tokenResult = await mp.createCardToken({
                cardNumber: cardNumber.replace(/\s/g, ''),
                cardholderName: cardholderName,
                cardExpirationMonth: cardExpMonth,
                cardExpirationYear: cardExpYear,
                securityCode: cardCvv,
                identificationType: docType,
                identificationNumber: docNumber.replace(/[.\-]/g, ''),
            });

            if (!tokenResult?.id) {
                throw new Error('Não foi possível gerar o token do cartão.');
            }

            console.log('💳 Token gerado:', tokenResult.id, '| Bandeira:', detectedBrand);

            const resolvedUserId = createdUserIdRef.current || createdUserId || '';
            console.log('👤 userId usado no payload:', resolvedUserId);

            if (!resolvedUserId) {
                throw new Error('ID do usuário não encontrado. Tente reiniciar o processo.');
            }

            const payload = {
                user_id: resolvedUserId,
                payer_email: userEmail,
                plan_id: planMPId,
                card_token_id: tokenResult.id,
                payment_method_id: detectedBrand || 'master',
                couponCode: couponCode,
                terms_accepted_version: termsAccepted ? CURRENT_TERMS_VERSION : undefined,
                privacy_accepted_version: privacyAccepted ? CURRENT_PRIVACY_VERSION : undefined
            };

            console.log('📤 Enviando para backend:', payload);

            const response = await fetch(`/api/subscription`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (response.ok && result.success) {
                // Se backend retornou checkout_url, redireciona para o MP
                if (result.checkout_url) {
                    console.log('🔄 Redirecionando para checkout MP:', result.checkout_url);
                    window.location.href = result.checkout_url;
                    return;
                }
                console.log('✅ Assinatura criada:', result.subscription);
                setSubscriptionData(result);
                setShowSuccess(true);
            } else {
                throw new Error(result.error || result.details || 'Erro ao criar assinatura');
            }

        } catch (error: any) {
            console.error('❌ Erro ao processar assinatura:', error);
            const msg = error.message || 'Erro ao processar pagamento';
            setCardError(msg);
            onError(msg);
        } finally {
            setLoading(false);
        }
    };

    const handleProceed = async () => {
        if (!userName || !userEmail || !userPassword) {
            setAccountError('Por favor, preencha todos os campos.');
            return;
        }

        // Validação básica de senha
        if (userPassword.length < 5) {
            setAccountError('A senha precisa ter no mínimo 5 caracteres.');
            return;
        }
        if (!/[!@#$%^&*(),.?":{}|<>_]/.test(userPassword)) {
            setAccountError('A senha precisa ter pelo menos um caractere especial (ex: @, #, $).');
            return;
        }

        const cleanEmail = userEmail.toLowerCase().trim();

        if (createdUserIdRef.current && lastRegisteredEmail.current === cleanEmail) {
            // Se o usuário apenas voltou e não alterou o email, avançamos para o passo 2
            // sem tentar criar a conta novamente para evitar erro de "email já em uso".
            setShowCardForm(true);
            return;
        }

        setLoading(true);
        setAccountError('');

        try {
            // Criar conta no Supabase antes de ir ao pagamento
            const authResult = await AuthService.register(
                cleanEmail,
                userPassword,
                null,
                userName
            );
            setCreatedUserId(authResult.user.id);
            createdUserIdRef.current = authResult.user.id; // atualizar ref imediatamente
            lastRegisteredEmail.current = cleanEmail; // armazena o email criado
            console.log('✅ Conta criada com sucesso, userId:', authResult.user.id);

            setShowCardForm(true);
        } catch (err: any) {
            console.error('❌ Erro ao criar conta:', err);
            setAccountError(err.message || 'Erro ao criar conta. Tente novamente.');
        } finally {
            setLoading(false);
        }
    };

    // Formata número do cartão com espaços a cada 4 dígitos
    const formatCardNumber = (value: string) => {
        const digits = value.replace(/\D/g, '').slice(0, 16);
        return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
    };

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            {/* Modal de Sucesso */}
            {showSuccess ? (
                <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-md w-full p-8 text-center animate-in fade-in zoom-in duration-300">
                    {/* Ícone de Sucesso */}
                    <div className="mx-auto w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mb-6">
                        <svg className="w-12 h-12 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                    </div>

                    {/* Mensagem de Sucesso */}
                    <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">
                        🎉 Assinatura Confirmada!
                    </h2>
                    <p className="text-gray-600 dark:text-gray-400 mb-2">
                        Sua assinatura foi criada com sucesso!
                    </p>
                    <p className="text-sm text-green-600 dark:text-green-400 font-semibold mb-2">
                        🎁 Você tem 2 dias de teste gratuito — nenhuma cobrança hoje.
                    </p>
                    <p className="text-sm text-gray-500 dark:text-gray-500 mb-8">
                        Após o período de teste, a cobrança de R$ {planPrice.toFixed(2)} será feita automaticamente.
                    </p>

                    {/* Botão de Login */}
                    <button
                        onClick={() => {
                            onSuccess(subscriptionData); // Chama callback original
                            onCancel(); // Fecha o modal
                        }}
                        className="w-full bg-indigo-600 text-white py-4 rounded-lg font-bold hover:bg-indigo-700 transition-all transform hover:scale-105"
                    >
                        Fazer Login
                    </button>

                    {/* Informação adicional */}
                    <div className="mt-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                        <p className="text-xs text-blue-800 dark:text-blue-200">
                            💡 Use o email <strong>{userEmail}</strong> para fazer login
                        </p>
                    </div>
                </div>
            ) : (
                <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                    <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center sticky top-0 bg-white dark:bg-gray-800 z-10">
                        <div>
                            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                                Assinar {planName}
                            </h2>
                            <p className="text-sm text-gray-600 dark:text-gray-400">
                                R$ {planPrice.toFixed(2)}/mês
                            </p>
                            <span className="inline-block mt-1 px-2 py-0.5 bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400 text-xs font-semibold rounded-full">
                                🎁 2 dias grátis — sem cobrança imediata
                            </span>
                        </div>
                        <button
                            onClick={onCancel}
                            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                            disabled={loading}
                        >
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>

                    <div className="p-6">
                        {!showCardForm ? (
                            <div className="space-y-4">
                                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
                                    Criar sua conta
                                </h3>
                                <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                                    Passo 1 de 2 — Crie sua conta para continuar para o pagamento.<br />
                                    <span className="text-green-600 dark:text-green-400 font-medium">✅ Seus primeiros 2 dias são grátis. A cobrança começa somente no 3º dia.</span>
                                </p>

                                {accountError && (
                                    <div className="p-3 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-300 text-sm font-semibold rounded-lg border border-red-100 dark:border-red-800 flex items-center gap-2">
                                        <span>⚠️</span> {accountError}
                                    </div>
                                )}
                                
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Nome Completo
                                    </label>
                                    <input
                                        type="text"
                                        value={userName}
                                        onChange={(e) => { setUserName(e.target.value); setAccountError(''); }}
                                        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
                                        placeholder="Seu nome completo"
                                        disabled={loading}
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Email
                                    </label>
                                    <input
                                        type="email"
                                        value={userEmail}
                                        onChange={(e) => { setUserEmail(e.target.value); setAccountError(''); }}
                                        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
                                        placeholder="seu@email.com"
                                        disabled={loading}
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Senha
                                    </label>
                                    <input
                                        type="password"
                                        value={userPassword}
                                        onChange={(e) => { setUserPassword(e.target.value); setAccountError(''); }}
                                        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
                                        placeholder="Mínimo 5 caracteres + símbolo (!@#$)"
                                        disabled={loading}
                                    />
                                    <p className="text-xs text-gray-400 mt-1 ml-1">Mínimo 5 letras e um símbolo (!@#$%)</p>
                                </div>

                                <button
                                    onClick={handleProceed}
                                    disabled={loading || !userName || !userEmail || !userPassword}
                                    className="w-full mt-6 bg-indigo-600 text-white py-3 rounded-lg font-bold hover:bg-indigo-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                                >
                                    {loading ? (
                                        <>
                                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                            Criando conta...
                                        </>
                                    ) : (
                                        'Criar conta e continuar →'
                                    )}
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="flex justify-between items-center mb-1">
                                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                                        Dados do Cartão
                                    </h3>
                                    <button
                                        onClick={() => setShowCardForm(false)}
                                        className="text-sm text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 font-medium transition-colors"
                                        disabled={loading}
                                    >
                                        ← Voltar para conta
                                    </button>
                                </div>
                                <p className="text-sm text-gray-500 dark:text-gray-400 mb-2">
                                    Passo 2 de 2 — Insira os dados do seu cartão de crédito.
                                </p>

                                {cardError && (
                                    <div className="p-3 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-300 text-sm font-semibold rounded-lg border border-red-100 dark:border-red-800 flex items-center gap-2">
                                        <span>⚠️</span> {cardError}
                                    </div>
                                )}

                                {/* Número do Cartão */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Número do Cartão
                                    </label>
                                    <input
                                        type="text"
                                        value={cardNumber}
                                        onChange={(e) => { setCardNumber(formatCardNumber(e.target.value)); setCardError(''); }}
                                        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white font-mono text-lg tracking-wider"
                                        placeholder="0000 0000 0000 0000"
                                        maxLength={19}
                                        disabled={loading}
                                    />
                                </div>

                                {/* Nome no Cartão */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Nome no Cartão
                                    </label>
                                    <input
                                        type="text"
                                        value={cardholderName}
                                        onChange={(e) => { setCardholderName(e.target.value.toUpperCase()); setCardError(''); }}
                                        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white uppercase"
                                        placeholder="NOME COMO ESTÁ NO CARTÃO"
                                        disabled={loading}
                                    />
                                </div>

                                {/* Validade e CVV */}
                                <div className="grid grid-cols-3 gap-3">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                            Mês
                                        </label>
                                        <input
                                            type="text"
                                            value={cardExpMonth}
                                            onChange={(e) => { setCardExpMonth(e.target.value.replace(/\D/g, '').slice(0, 2)); setCardError(''); }}
                                            className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white text-center font-mono"
                                            placeholder="MM"
                                            maxLength={2}
                                            disabled={loading}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                            Ano
                                        </label>
                                        <input
                                            type="text"
                                            value={cardExpYear}
                                            onChange={(e) => { setCardExpYear(e.target.value.replace(/\D/g, '').slice(0, 4)); setCardError(''); }}
                                            className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white text-center font-mono"
                                            placeholder="AAAA"
                                            maxLength={4}
                                            disabled={loading}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                            CVV
                                        </label>
                                        <input
                                            type="text"
                                            value={cardCvv}
                                            onChange={(e) => { setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4)); setCardError(''); }}
                                            className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white text-center font-mono"
                                            placeholder="123"
                                            maxLength={4}
                                            disabled={loading}
                                        />
                                    </div>
                                </div>

                                {/* CPF */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        CPF do Titular
                                    </label>
                                    <input
                                        type="text"
                                        value={docNumber}
                                        onChange={(e) => { setDocNumber(e.target.value.replace(/\D/g, '').slice(0, 11)); setCardError(''); }}
                                        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white font-mono"
                                        placeholder="000.000.000-00"
                                        maxLength={11}
                                        disabled={loading}
                                    />
                                </div>

                                {/* Cupom */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Cupom de Desconto (opcional)
                                    </label>
                                    <input
                                        type="text"
                                        value={couponCode}
                                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                                        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white uppercase"
                                        placeholder="EX: DESCONTO50"
                                        disabled={loading}
                                    />
                                    <p className="text-xs text-gray-500 mt-1">O desconto será aplicado no primeiro mês.</p>
                                </div>

                                {/* Checkboxes de Aceite */}
                                <div className="space-y-3 mb-4">
                                    <label className="flex items-start gap-3 cursor-pointer group">
                                        <div className="flex-shrink-0 mt-0.5">
                                            <input
                                                type="checkbox"
                                                checked={termsAccepted}
                                                onChange={(e) => setTermsAccepted(e.target.checked)}
                                                className="w-5 h-5 rounded-md border-2 border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 transition-all cursor-pointer"
                                            />
                                        </div>
                                        <span className="text-sm text-gray-600 dark:text-gray-400 leading-tight">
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
                                        <span className="text-sm text-gray-600 dark:text-gray-400 leading-tight">
                                            Eu li e concordo com a{' '}
                                            <Link href="/politica-de-privacidade" target="_blank" className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline">
                                                Política de Privacidade
                                            </Link>
                                        </span>
                                    </label>
                                </div>

                                {/* Botão de Pagamento */}
                                <button
                                    onClick={handleCardSubmit}
                                    disabled={loading || !cardNumber || !cardExpMonth || !cardExpYear || !cardCvv || !cardholderName || !docNumber || !termsAccepted || !privacyAccepted}
                                    className="w-full mt-4 bg-indigo-600 text-white py-4 rounded-lg font-bold hover:bg-indigo-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                                >
                                    {loading ? (
                                        <>
                                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                            Processando assinatura...
                                        </>
                                    ) : (
                                        `Assinar — R$ ${planPrice.toFixed(2)}/mês`
                                    )}
                                </button>

                                <div className="mt-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                                    <p className="text-sm text-blue-800 dark:text-blue-200">
                                        🔒 Pagamento seguro via Mercado Pago
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default CardPaymentModal;