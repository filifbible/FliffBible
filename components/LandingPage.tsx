import React, { useState, useRef, useEffect, useCallback } from 'react';
import CardPaymentModal from './CardPaymentModal';
import SubscriptionManageModal from './SubscriptionManageModal';
import { supabase } from '../services/supabase';
import video1 from '../assets/Filipe Montion Desing (1).mp4';

interface LandingPageProps {
    onLogin: () => void;
}

const PLANS_CONFIG = {
    essencial: {
        name: 'Essencial',
        price: 12.90,
        profilesText: '1 Perfil individual',
        badge: null,
        description: 'Ideal para uso pessoal e devocional diário.',
        features: [
            '1 Perfil individual',
            'Devocionais diários completos',
            'Missões bíblicas e desafios',
            'Voz da Fé e Leitura da Bíblia',
        ]
    },
    duo: {
        name: 'Duo',
        price: 19.90,
        profilesText: 'Até 2 Perfis',
        badge: 'Mais Econômico',
        description: 'Perfeito para casais ou irmãos estudarem juntos.',
        features: [
            'Até 2 Perfis independentes',
            'Tudo do plano Essencial',
            'Missões de Arte e Desenhos',
            'Histórico e conquistas separadas',
        ]
    },
    familia: {
        name: 'Família',
        price: 27.90,
        profilesText: 'Até 4 Perfis',
        badge: 'Mais Popular',
        description: 'A experiência bíblica completa para toda a família.',
        features: [
            'Até 4 Perfis personalizados',
            'Crianças, Adolescentes e Adultos',
            'IA Generativa de Temas',
            'Relatórios e Rankings familiares',
        ]
    }
};

const CHURCH_MINISTRY_MODES = {
    kids: {
        tag: 'Ministério Infantil & EBD',
        title: 'Crianças no Templo e no Lar',
        subtitle: 'As histórias da Escola Bíblica ganham vida a semana toda com leitura narrada, personagens e missões de arte.',
        verse: '“Ensina a criança no caminho em que deve andar, e até quando envelhecer não se desviará dele.” — Provérbios 22:6',
        mission: '🎨 Missão Bíblica: Ilustre a passagem da Arca da Aliança e responda o quiz do culto (+80 XP)',
        badge: '🌟 Ministério Kids',
        icon: '🧒',
        forWho: 'Para crianças de 4 a 10 anos da sua igreja',
    },
    teen: {
        tag: 'Juventude & Adolescentes',
        title: 'Geração Firme na Palavra',
        subtitle: 'Discipulado prático, dilemas da juventude respondidos biblicamente, ofensivas de leitura e devocionais dinâmicos.',
        verse: '“Jovens, eu vos escrevi, porque sois fortes, e a palavra de Deus permanece em vós.” — 1 João 2:14',
        mission: '⚡ Desafio do Reino: 7 dias de ofensiva em Provérbios + Estudo temático sobre santidade (+150 XP)',
        badge: '🔥 Juventude Viva',
        icon: '⚡',
        forWho: 'Para adolescentes e jovens da igreja',
    },
    familia: {
        tag: 'Culto Doméstico & Pais',
        title: 'A Mesa da Família como Altar',
        subtitle: 'Guias devocionais prontos para pais conduzirem momentos de oração, reflexão e comunhão bíblica em casa.',
        verse: '“Eu e a minha casa serviremos ao Senhor.” — Josué 24:15',
        mission: '📖 Altar no Lar: Devocional compartilhado com perguntas reflexivas para a família à mesa',
        badge: '👨‍👩‍👧‍👦 Culto no Lar',
        icon: '🕊️',
        forWho: 'Para pais e mães sacerdotes do lar',
    },
    igreja: {
        tag: 'Pequenos Grupos & Células',
        title: 'Extensão da Igreja Local',
        subtitle: 'Conecte os ensinamentos do domingo com a prática diária dos membros, promovendo constância espiritual coletiva.',
        verse: '“E todos os dias, no templo e de casa em casa, não cessavam de ensinar e de anunciar Jesus Cristo.” — Atos 5:42',
        mission: '⛪ Comunhão: Compartilhe conquistas e metas de leitura com seu grupo de discipulado',
        badge: '⛪ Igreja Viva',
        icon: '🏛️',
        forWho: 'Para pastores, líderes de células e professores',
    },
};

const LandingPage: React.FC<LandingPageProps> = ({ onLogin }) => {
    const [showCardPayment, setShowCardPayment] = useState(false);
    const [selectedPlan, setSelectedPlan] = useState<'essencial' | 'duo' | 'familia' | null>(null);
    const [isMuted, setIsMuted] = useState(true);
    const [activeMinistry, setActiveMinistry] = useState<'kids' | 'teen' | 'familia' | 'igreja'>('kids');
    const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
    const [loggedUserId, setLoggedUserId] = useState<string | null>(null);
    const [userSubscription, setUserSubscription] = useState<{
        isActive: boolean;
        status: string;
        planKey: 'essencial' | 'duo' | 'familia';
        planName: string;
    } | null>(null);
    const videoRef = useRef<HTMLVideoElement>(null);

    const loadLoggedSubscription = useCallback(async () => {
        if (!supabase) return;
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user) {
                setLoggedUserId(null);
                setUserSubscription(null);
                return;
            }
            setLoggedUserId(session.user.id);

            const res = await fetch('/api/subscription-status', {
                headers: { Authorization: `Bearer ${session.access_token}` },
            });
            if (res.ok) {
                const subData = await res.json();
                setUserSubscription({
                    isActive: !!subData.isActive,
                    status: subData.status || 'inactive',
                    planKey: subData.planKey || 'familia',
                    planName: subData.planName || PLANS_CONFIG[subData.planKey as 'essencial' | 'duo' | 'familia']?.name || 'Família',
                });
            }
        } catch (err) {
            console.warn('Erro ao carregar sessão na LandingPage:', err);
        }
    }, []);

    useEffect(() => {
        loadLoggedSubscription();
    }, [loadLoggedSubscription]);

    const toggleMute = () => {
        if (videoRef.current) {
            videoRef.current.muted = !videoRef.current.muted;
            setIsMuted(videoRef.current.muted);
        }
    };

    const scrollToPlans = () => {
        const plansSection = document.getElementById('plans');
        if (plansSection) {
            plansSection.scrollIntoView({ behavior: 'smooth' });
        }
    };

    const handleOpenCardPayment = (planId: 'essencial' | 'duo' | 'familia') => {
        setSelectedPlan(planId);
        setShowCardPayment(true);
    };

    const handleCancelCardPayment = () => {
        setShowCardPayment(false);
        setSelectedPlan(null);
    };

    const handleSubscriptionSuccess = (result: any) => {
        console.log('✅ Assinatura criada:', result);
        setShowCardPayment(false);
        setSelectedPlan(null);
        onLogin();
    };

    const handleSubscriptionError = (error: string) => {
        console.error('❌ Erro na assinatura:', error);
    };

    return (
        <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] font-outfit selection:bg-[#3B82F6] selection:text-[#F8FAFC] overflow-x-hidden">

            {/* Top Announcement Bar com Estética Eclesial / Reino */}
            <div className="bg-[#1E40AF] text-[#F8FAFC] border-b-2 border-[#0F172A] py-2 px-4 text-center font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2">
                <span>✝️</span>
                <span>A Palavra viva da igreja para o seu lar • Segunda a Domingo com Jesus</span>
                <span className="hidden sm:inline">⛪</span>
            </div>

            {/* Navbar Estilo Neo-Brutalista / Igreja Moderna */}
            <nav className="sticky top-0 w-full z-50 bg-[#F8FAFC]/95 backdrop-blur-md border-b-[3px] border-[#0F172A]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-[#3B82F6] border-2 border-[#0F172A] flex items-center justify-center text-2xl shadow-[3px_3px_0px_#0F172A]">
                            📖
                        </div>
                        <div className="leading-tight">
                            <span
                                className="font-black text-2xl sm:text-3xl tracking-tight uppercase text-[#0F172A] block"
                                style={{
                                    textShadow: '2px 2px 0px #E2E8F0',
                                }}
                            >
                                FILIF <span className="text-[#3B82F6]">BIBLE+</span>
                            </span>
                            <span className="text-[10px] font-black uppercase tracking-widest text-[#1E40AF] block">
                                Igreja & Família no Reino
                            </span>
                        </div>
                    </div>

                    <div className="hidden lg:flex items-center gap-6 text-xs font-black uppercase tracking-wider text-[#0F172A]">
                        <a href="#proposito" className="hover:text-[#3B82F6] transition-colors">Propósito</a>
                        <a href="#discipulado" className="hover:text-[#3B82F6] transition-colors">Discipulado</a>
                        <a href="#recursos" className="hover:text-[#3B82F6] transition-colors">Recursos</a>
                        <a href="#plans" className="hover:text-[#3B82F6] transition-colors">Planos da Igreja</a>
                    </div>

                    <div className="flex items-center gap-2.5 sm:gap-3">
                        {loggedUserId ? (
                            <>
                                <button
                                    onClick={() => setShowSubscriptionModal(true)}
                                    className="bg-[#E2E8F0] hover:bg-[#3B82F6] text-[#0F172A] hover:text-[#F8FAFC] border-2 border-[#0F172A] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider shadow-[3px_3px_0px_#0F172A] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-1.5"
                                >
                                    <span>💳</span>
                                    <span>Minha Assinatura</span>
                                    {userSubscription?.isActive && (
                                        <span className="hidden md:inline-block bg-[#1E40AF] text-[#F8FAFC] text-[10px] px-2 py-0.5 rounded-full ml-1">
                                            {userSubscription.status === 'cancelled' ? 'Cancelada' : userSubscription.planName}
                                        </span>
                                    )}
                                </button>
                                <button
                                    onClick={() => { window.location.href = '/home'; }}
                                    className="bg-[#3B82F6] hover:bg-[#1E40AF] text-[#F8FAFC] border-2 border-[#0F172A] px-4 sm:px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider shadow-[4px_4px_0px_#0F172A] hover:shadow-[1px_1px_0px_#0F172A] hover:translate-x-[3px] hover:translate-y-[3px] transition-all"
                                >
                                    Entrar no App →
                                </button>
                            </>
                        ) : (
                            <>
                                <button 
                                    onClick={onLogin}
                                    className="font-black text-[#0F172A] hover:bg-[#E2E8F0] border-2 border-[#0F172A] px-4 py-2 rounded-xl text-xs sm:text-sm uppercase tracking-wider shadow-[2px_2px_0px_#0F172A] hover:translate-x-[1px] hover:translate-y-[1px] transition-all"
                                >
                                    Entrar
                                </button>
                                <button 
                                    onClick={scrollToPlans}
                                    className="bg-[#3B82F6] hover:bg-[#1E40AF] text-[#F8FAFC] border-2 border-[#0F172A] px-5 sm:px-6 py-2.5 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider shadow-[4px_4px_0px_#0F172A] hover:shadow-[1px_1px_0px_#0F172A] hover:translate-x-[3px] hover:translate-y-[3px] transition-all"
                                >
                                    Assinar Agora ⚡
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </nav>

            {/* Hero Section Estilo Igreja Pop & Cartaz do Reino */}
            <section className="pt-16 pb-20 lg:pt-24 lg:pb-32 relative bg-[#3B82F6] border-b-[4px] border-[#0F172A] overflow-hidden">
                {/* Elementos Gráficos de Fundo Estilo Poster */}
                <div className="absolute inset-0 opacity-15 pointer-events-none"
                    style={{
                        backgroundImage: 'radial-gradient(#F8FAFC 2px, transparent 2px)',
                        backgroundSize: '32px 32px',
                    }}
                ></div>

                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                    <div className="grid lg:grid-cols-12 gap-12 items-center">

                        {/* Coluna Esquerda: Texto de Impacto Cristão */}
                        <div className="lg:col-span-7 text-center lg:text-left">
                            {/* Badge do Reino */}
                            <div className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#F8FAFC] border-[3px] border-[#0F172A] text-[#0F172A] font-black text-xs sm:text-sm uppercase tracking-wider mb-6 shadow-[4px_4px_0px_#0F172A] -rotate-1">
                                <span>⛪</span> A Igreja no Domingo. A Bíblia no Lar a Semana Toda.
                            </div>

                            {/* Título Monumental 3D com Contorno Preto Sólido (Inspirado no estilo que o usuário amou) */}
                            <h1
                                className="text-5xl sm:text-7xl lg:text-[5.25rem] font-black uppercase tracking-tight leading-[0.93] text-[#F8FAFC] mb-6"
                                style={{
                                    WebkitTextStroke: '2.5px #0F172A',
                                    textShadow: '6px 7px 0px #0F172A',
                                }}
                            >
                                DISCIPULADO BÍBLICO PARA A{' '}
                                <span className="text-[#E2E8F0] block mt-1">
                                    SUA FAMÍLIA.
                                </span>
                            </h1>

                            <p className="text-base sm:text-xl text-[#0F172A] font-bold mb-8 max-w-xl mx-auto lg:mx-0 leading-relaxed bg-[#F8FAFC] p-4 rounded-2xl border-[3px] border-[#0F172A] shadow-[5px_5px_0px_#0F172A]">
                                Fortaleça as crianças na Escola Bíblica, inspire os adolescentes com desafios reais e resgate o culto doméstico no lar com uma experiência bíblica 100% cristocêntrica e interativa.
                            </p>

                            {/* Botões de Ação com efeito físico */}
                            <div className="flex flex-col sm:flex-row justify-center lg:justify-start gap-4">
                                <button 
                                    onClick={scrollToPlans}
                                    className="bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#0F172A] border-[3px] border-[#0F172A] px-8 py-4 rounded-2xl font-black text-lg uppercase tracking-wider shadow-[5px_5px_0px_#0F172A] hover:shadow-[1px_1px_0px_#0F172A] hover:translate-x-[4px] hover:translate-y-[4px] transition-all flex items-center justify-center gap-3"
                                >
                                    <span>Conhecer os Planos</span>
                                    <span>✝️</span>
                                </button>
                                <button 
                                    onClick={onLogin}
                                    className="bg-[#1E40AF] hover:bg-[#0F172A] text-[#F8FAFC] border-[3px] border-[#0F172A] px-8 py-4 rounded-2xl font-black text-lg uppercase tracking-wider shadow-[5px_5px_0px_#0F172A] hover:shadow-[1px_1px_0px_#0F172A] hover:translate-x-[4px] hover:translate-y-[4px] transition-all text-center"
                                >
                                    Já Sou Membro
                                </button>
                            </div>

                            {/* Selos de Confiança Cristã */}
                            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 mt-8">
                                <span className="bg-[#1E40AF] text-[#F8FAFC] border-2 border-[#0F172A] px-3.5 py-1 rounded-xl text-xs font-black uppercase shadow-[2px_2px_0px_#0F172A]">
                                    ✓ Doutrina Bíblica Pura
                                </span>
                                <span className="bg-[#F8FAFC] text-[#0F172A] border-2 border-[#0F172A] px-3.5 py-1 rounded-xl text-xs font-black uppercase shadow-[2px_2px_0px_#0F172A]">
                                    ✓ Livre de Anúncios e Distrações
                                </span>
                                <span className="bg-[#E2E8F0] text-[#0F172A] border-2 border-[#0F172A] px-3.5 py-1 rounded-xl text-xs font-black uppercase shadow-[2px_2px_0px_#0F172A]">
                                    ✓ Ideal para EBD e Culto no Lar
                                </span>
                            </div>
                        </div>

                        {/* Coluna Direita: Vídeo Demonstrativo Pop com Selo Flutuante */}
                        <div className="lg:col-span-5 relative flex justify-center">
                            {/* Selo Flutuante da Igreja */}
                            <div className="-top-6 right-2 sm:right-8 z-20 bg-[#F8FAFC] border-[3px] border-[#0F172A] text-[#0F172A] px-4 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-[5px_5px_0px_#0F172A] rotate-3 absolute flex items-center gap-2">
                                <span className="text-xl">🔥</span>
                                <div>
                                    <span className="block leading-none text-[#1E40AF]">Igreja & Casa</span>
                                    <span className="text-[10px] text-[#0F172A]/70">Conectados na Fé</span>
                                </div>
                            </div>

                            {/* Moldura do Vídeo com bordas sólidas */}
                            <div className="relative rounded-[2.5rem] overflow-hidden border-[4px] border-[#0F172A] bg-[#0F172A] shadow-[12px_14px_0px_#0F172A] aspect-[9/16] max-w-[285px] w-full">
                                <video
                                    ref={videoRef}
                                    src={video1}
                                    autoPlay
                                    muted
                                    loop
                                    playsInline
                                    className="w-full h-full object-cover rounded-[2.1rem]"
                                />
                                <button
                                    onClick={toggleMute}
                                    className="absolute bottom-4 right-4 bg-[#F8FAFC] hover:bg-[#E2E8F0] border-2 border-[#0F172A] text-[#0F172A] px-4 py-2 rounded-xl flex items-center gap-2 text-xs font-black uppercase tracking-wider transition-all shadow-[3px_3px_0px_#0F172A]"
                                    title={isMuted ? 'Ativar som' : 'Desativar som'}
                                >
                                    <span>{isMuted ? '🔇' : '🔊'}</span>
                                    <span>{isMuted ? 'Som' : 'Mudo'}</span>
                                </button>
                            </div>
                        </div>

                    </div>
                </div>
            </section>

            {/* Faixa Inclinada Estilo Ministério / Igreja Local */}
            <div className="relative z-20 -mx-4 my-2 bg-[#F8FAFC] border-y-[4px] border-[#0F172A] py-4 shadow-[0_6px_0px_#0F172A] -rotate-1">
                <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-around gap-6 text-[#0F172A] font-black text-xs sm:text-sm uppercase tracking-wider">
                    <span className="flex items-center gap-2">📖 Bíblia Narrada na Voz da Fé</span>
                    <span className="flex items-center gap-2">🎨 Missões de Desenhos Bíblicos</span>
                    <span className="flex items-center gap-2">👨‍👩‍👧‍👦 Culto Doméstico Guiado</span>
                    <span className="flex items-center gap-2">⛪ Apoio ao Ministério Infantil & Jovens</span>
                </div>
            </div>

            {/* Seção Interativa de Discipulado da Igreja Local */}
            <section id="discipulado" className="py-20 lg:py-28 bg-[#F8FAFC] relative">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    
                    <div className="text-center max-w-3xl mx-auto mb-16">
                        <span className="inline-block bg-[#E2E8F0] border-2 border-[#0F172A] text-[#0F172A] font-black tracking-widest uppercase text-xs px-4 py-1.5 rounded-full shadow-[3px_3px_0px_#0F172A] mb-4">
                            Discipulado por Gerações
                        </span>
                        <h2
                            className="text-4xl sm:text-5xl lg:text-6xl font-black uppercase text-[#0F172A] tracking-tight"
                            style={{
                                textShadow: '3px 3px 0px #E2E8F0',
                            }}
                        >
                            A PALAVRA PARA <span className="text-[#3B82F6]">TODA A IGREJA</span>
                        </h2>
                        <p className="text-base sm:text-lg font-bold text-[#0F172A]/80 mt-4">
                            Veja como o Filif Bible+ apoia cada ministério e cada membro da família cristã:
                        </p>
                    </div>

                    {/* Abas Estilo Stickers Neo-Brutalistas */}
                    <div className="flex flex-wrap justify-center gap-3 sm:gap-4 mb-12">
                        {(['kids', 'teen', 'familia', 'igreja'] as const).map((key) => {
                            const isSelected = activeMinistry === key;
                            const item = CHURCH_MINISTRY_MODES[key];
                            return (
                                <button
                                    key={key}
                                    onClick={() => setActiveMinistry(key)}
                                    className={`px-5 py-3 rounded-2xl font-black text-xs sm:text-sm uppercase tracking-wider border-[3px] border-[#0F172A] transition-all flex items-center gap-2 ${
                                        isSelected
                                            ? 'bg-[#3B82F6] text-[#F8FAFC] shadow-[5px_5px_0px_#0F172A] -translate-y-1'
                                            : 'bg-[#E2E8F0] text-[#0F172A] shadow-[2px_2px_0px_#0F172A] hover:bg-[#F8FAFC]'
                                    }`}
                                >
                                    <span>{item.icon}</span>
                                    <span>{item.tag}</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Card Principal da Aba Selecionada */}
                    <div className="bg-[#E2E8F0] rounded-[2.8rem] border-[4px] border-[#0F172A] p-6 sm:p-10 lg:p-12 shadow-[10px_10px_0px_#0F172A] max-w-5xl mx-auto">
                        <div className="grid lg:grid-cols-12 gap-8 items-center">
                            
                            <div className="lg:col-span-7 space-y-4">
                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#3B82F6] border-2 border-[#0F172A] text-[#F8FAFC] text-xs font-black uppercase shadow-[2px_2px_0px_#0F172A]">
                                    <span>{CHURCH_MINISTRY_MODES[activeMinistry].badge}</span>
                                    <span>•</span>
                                    <span>{CHURCH_MINISTRY_MODES[activeMinistry].forWho}</span>
                                </div>
                                
                                <h3 className="text-3xl sm:text-4xl font-black uppercase text-[#0F172A]">
                                    {CHURCH_MINISTRY_MODES[activeMinistry].title}
                                </h3>

                                <p className="text-base sm:text-lg font-bold text-[#0F172A]/85 leading-relaxed">
                                    {CHURCH_MINISTRY_MODES[activeMinistry].subtitle}
                                </p>

                                <div className="bg-[#F8FAFC] border-[3px] border-[#0F172A] rounded-2xl p-4 shadow-[4px_4px_0px_#0F172A]">
                                    <span className="block text-[11px] font-black uppercase text-[#1E40AF] mb-1">Missão Prática da Semana</span>
                                    <p className="font-black text-sm text-[#0F172A]">
                                        {CHURCH_MINISTRY_MODES[activeMinistry].mission}
                                    </p>
                                </div>
                            </div>

                            <div className="lg:col-span-5 bg-[#1E40AF] text-[#F8FAFC] rounded-[2rem] border-[3px] border-[#0F172A] p-6 sm:p-8 shadow-[6px_6px_0px_#0F172A] flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center gap-2 mb-4 text-[#F8FAFC] font-black text-xs uppercase tracking-widest pb-3 border-b-2 border-[#F8FAFC]/20">
                                        <span>📜</span> Versículo Base
                                    </div>
                                    <blockquote className="text-base sm:text-lg font-bold italic leading-relaxed text-[#F8FAFC] mb-6">
                                        {CHURCH_MINISTRY_MODES[activeMinistry].verse}
                                    </blockquote>
                                </div>
                                <div className="bg-[#0F172A] text-[#F8FAFC] rounded-xl p-3 border border-[#F8FAFC]/30 text-center text-xs font-black uppercase tracking-wider">
                                    ✝️ Fortalecendo a Fé Coletiva
                                </div>
                            </div>

                        </div>
                    </div>

                </div>
            </section>

            {/* Seção de 3 Pilares Eclesiais */}
            <section id="proposito" className="py-20 bg-[#0F172A] text-[#F8FAFC] border-y-[4px] border-[#0F172A] relative">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    
                    <div className="text-center max-w-3xl mx-auto mb-16">
                        <span className="inline-block bg-[#3B82F6] border-2 border-[#F8FAFC] text-[#F8FAFC] font-black uppercase text-xs px-4 py-1.5 rounded-full mb-3 shadow-[3px_3px_0px_#1E40AF]">
                            Por que Igrejas & Famílias Adotam
                        </span>
                        <h2 className="text-3xl sm:text-5xl font-black uppercase text-[#F8FAFC] tracking-tight">
                            UMA FERRAMENTA CRISTÃ <span className="text-[#3B82F6]">INABALÁVEL</span>
                        </h2>
                    </div>

                    <div className="grid md:grid-cols-3 gap-8">
                        
                        <div className="bg-[#1E40AF] rounded-[2.2rem] p-8 border-[3px] border-[#F8FAFC] shadow-[8px_8px_0px_#3B82F6] flex flex-col justify-between">
                            <div>
                                <span className="w-12 h-12 rounded-2xl bg-[#F8FAFC] text-[#0F172A] border-2 border-[#0F172A] font-black text-2xl flex items-center justify-center mb-6 shadow-[3px_3px_0px_#0F172A]">
                                    ⛪
                                </span>
                                <h3 className="text-2xl font-black uppercase mb-3 text-[#F8FAFC]">Extensão da Igreja</h3>
                                <p className="text-sm font-semibold text-[#E2E8F0] leading-relaxed">
                                    O que as crianças e jovens aprendem no culto infantil e nos grupos de domingo ganha reforço diário no lar durante toda a semana.
                                </p>
                            </div>
                            <div className="mt-6 pt-4 border-t border-[#F8FAFC]/20 text-xs font-black uppercase text-[#E2E8F0]">
                                🛡️ Discipulado Contínuo
                            </div>
                        </div>

                        <div className="bg-[#3B82F6] rounded-[2.2rem] p-8 border-[3px] border-[#F8FAFC] shadow-[8px_8px_0px_#F8FAFC] flex flex-col justify-between">
                            <div>
                                <span className="w-12 h-12 rounded-2xl bg-[#0F172A] text-[#F8FAFC] border-2 border-[#F8FAFC] font-black text-2xl flex items-center justify-center mb-6 shadow-[3px_3px_0px_#F8FAFC]">
                                    🛡️
                                </span>
                                <h3 className="text-2xl font-black uppercase mb-3 text-[#F8FAFC]">Ambiente 100% Santo</h3>
                                <p className="text-sm font-semibold text-[#F8FAFC] leading-relaxed">
                                    Sem algoritmos predatórios, sem anúncios mundanos e sem influências nocivas. Apenas a Palavra de Deus em linguagem acessível e reverente.
                                </p>
                            </div>
                            <div className="mt-6 pt-4 border-t border-[#F8FAFC]/30 text-xs font-black uppercase text-[#F8FAFC]">
                                🕊️ Paz para os Pais
                            </div>
                        </div>

                        <div className="bg-[#F8FAFC] text-[#0F172A] rounded-[2.2rem] p-8 border-[3px] border-[#0F172A] shadow-[8px_8px_0px_#3B82F6] flex flex-col justify-between">
                            <div>
                                <span className="w-12 h-12 rounded-2xl bg-[#3B82F6] text-[#F8FAFC] border-2 border-[#0F172A] font-black text-2xl flex items-center justify-center mb-6 shadow-[3px_3px_0px_#0F172A]">
                                    🏆
                                </span>
                                <h3 className="text-2xl font-black uppercase mb-3 text-[#0F172A]">Constância Gamificada</h3>
                                <p className="text-sm font-bold text-[#0F172A]/80 leading-relaxed">
                                    Medalhas, ofensivas diárias e missões de arte que transformam o estudo bíblico em uma paixão diária para os filhos.
                                </p>
                            </div>
                            <div className="mt-6 pt-4 border-t border-[#0F172A]/20 text-xs font-black uppercase text-[#1E40AF]">
                                ⚡ Hábito com Propósito
                            </div>
                        </div>

                    </div>
                </div>
            </section>

            {/* Pricing Section - Planos voltados para a Família e a Igreja */}
            <section id="plans" className="py-20 lg:py-28 bg-[#E2E8F0] relative">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    
                    <div className="text-center mb-12">
                        <span className="inline-block bg-[#1E40AF] border-2 border-[#0F172A] text-[#F8FAFC] font-black tracking-widest uppercase text-xs px-4 py-1.5 rounded-full shadow-[3px_3px_0px_#0F172A] mb-4">
                            Investimento no Reino
                        </span>
                        <h2
                            className="text-4xl md:text-6xl font-black uppercase text-[#0F172A] tracking-tight"
                            style={{
                                textShadow: '3px 3px 0px #F8FAFC',
                            }}
                        >
                            PLANOS PARA O <span className="text-[#3B82F6]">SEU LAR</span>
                        </h2>
                        <p className="text-[#0F172A] font-bold max-w-2xl mx-auto mt-4 text-base sm:text-lg">
                            Escolha o plano ideal para o tamanho da sua família e apoie a formação cristã dos seus filhos.
                        </p>
                    </div>

                    {/* Painel Rápido da Assinatura Atual (Para Cliente Logado) */}
                    {loggedUserId && (
                        <div className="max-w-4xl mx-auto mb-12 bg-[#F8FAFC] rounded-[2rem] p-6 border-[3px] border-[#0F172A] shadow-[8px_8px_0px_#0F172A] flex flex-col sm:flex-row items-center justify-between gap-4">
                            <div className="flex items-center gap-4 text-center sm:text-left">
                                <div className="w-14 h-14 rounded-2xl bg-[#3B82F6] border-2 border-[#0F172A] flex items-center justify-center text-2xl shadow-[3px_3px_0px_#0F172A] shrink-0">
                                    💳
                                </div>
                                <div>
                                    <span className="text-[11px] font-black uppercase tracking-widest text-[#1E40AF] block">
                                        Sua Assinatura Atual
                                    </span>
                                    <h3 className="text-xl sm:text-2xl font-black uppercase text-[#0F172A]">
                                        {userSubscription?.isActive
                                            ? `Plano ${userSubscription.planName}`
                                            : 'Nenhum Plano Ativo'}
                                        {userSubscription?.isActive && (
                                            <span
                                                className={`ml-3 text-xs px-3 py-1 rounded-full border border-[#0F172A] align-middle ${
                                                    userSubscription.status === 'cancelled'
                                                        ? 'bg-red-500 text-[#F8FAFC]'
                                                        : 'bg-[#3B82F6] text-[#F8FAFC]'
                                                }`}
                                            >
                                                {userSubscription.status === 'cancelled' ? 'Cancelada' : '✓ Ativa'}
                                            </span>
                                        )}
                                    </h3>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowSubscriptionModal(true)}
                                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#1E40AF] hover:bg-[#0F172A] text-[#F8FAFC] border-2 border-[#0F172A] font-black text-xs uppercase tracking-wider shadow-[4px_4px_0px_#0F172A] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#0F172A] transition-all shrink-0"
                            >
                                ⚙️ Gerenciar / Cancelar Assinatura
                            </button>
                        </div>
                    )}

                    <div className="grid md:grid-cols-3 gap-8 items-stretch">

                        {/* Plano Essencial */}
                        <div className="bg-[#F8FAFC] rounded-[2.5rem] p-8 border-[3px] border-[#0F172A] shadow-[8px_8px_0px_#0F172A] flex flex-col justify-between">
                            <div>
                                <span className="inline-block px-3.5 py-1 bg-[#E2E8F0] border-2 border-[#0F172A] text-[#0F172A] text-xs font-black rounded-full mb-4">
                                    👤 {PLANS_CONFIG.essencial.profilesText}
                                </span>
                                <h3 className="text-2xl font-black uppercase text-[#0F172A] mb-2">{PLANS_CONFIG.essencial.name}</h3>
                                <p className="text-xs font-bold text-[#0F172A]/70 mb-6">{PLANS_CONFIG.essencial.description}</p>
                                <div className="flex items-baseline mb-6">
                                    <span className="text-4xl font-black text-[#0F172A]">R$ 12,90</span>
                                    <span className="text-[#0F172A]/70 font-black ml-2">/mês</span>
                                </div>
                                <ul className="space-y-4 mb-8">
                                    {PLANS_CONFIG.essencial.features.map((f, i) => (
                                        <li key={i} className="flex items-center text-[#0F172A] font-bold text-sm">
                                            <span className="mr-3 bg-[#3B82F6] text-[#F8FAFC] border border-[#0F172A] rounded-full w-5 h-5 flex items-center justify-center text-xs font-black">✓</span> {f}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <button
                                onClick={() => handleOpenCardPayment('essencial')}
                                className="w-full py-4 rounded-xl font-black bg-[#E2E8F0] hover:bg-[#3B82F6] text-[#0F172A] hover:text-[#F8FAFC] border-2 border-[#0F172A] shadow-[4px_4px_0px_#0F172A] hover:shadow-[1px_1px_0px_#0F172A] hover:translate-x-[3px] hover:translate-y-[3px] transition-all uppercase tracking-wider text-sm"
                            >
                                Assinar Essencial
                            </button>
                        </div>

                        {/* Plano Duo */}
                        <div className="bg-[#F8FAFC] rounded-[2.5rem] p-8 border-[3px] border-[#0F172A] shadow-[8px_8px_0px_#1E40AF] flex flex-col justify-between relative">
                            <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#1E40AF] border-2 border-[#0F172A] text-[#F8FAFC] px-4 py-1 rounded-full text-xs font-black uppercase tracking-widest shadow-[3px_3px_0px_#0F172A]">
                                {PLANS_CONFIG.duo.badge}
                            </div>
                            <div>
                                <span className="inline-block px-3.5 py-1 bg-[#E2E8F0] border-2 border-[#0F172A] text-[#0F172A] text-xs font-black rounded-full mb-4">
                                    👥 {PLANS_CONFIG.duo.profilesText}
                                </span>
                                <h3 className="text-2xl font-black uppercase text-[#0F172A] mb-2">{PLANS_CONFIG.duo.name}</h3>
                                <p className="text-xs font-bold text-[#0F172A]/70 mb-6">{PLANS_CONFIG.duo.description}</p>
                                <div className="flex items-baseline mb-6">
                                    <span className="text-4xl font-black text-[#1E40AF]">R$ 19,90</span>
                                    <span className="text-[#0F172A]/70 font-black ml-2">/mês</span>
                                </div>
                                <ul className="space-y-4 mb-8">
                                    {PLANS_CONFIG.duo.features.map((f, i) => (
                                        <li key={i} className="flex items-center text-[#0F172A] font-bold text-sm">
                                            <span className="mr-3 bg-[#1E40AF] text-[#F8FAFC] border border-[#0F172A] rounded-full w-5 h-5 flex items-center justify-center text-xs font-black">✓</span> {f}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <button
                                onClick={() => handleOpenCardPayment('duo')}
                                className="w-full py-4 rounded-xl font-black bg-[#1E40AF] hover:bg-[#3B82F6] text-[#F8FAFC] border-2 border-[#0F172A] shadow-[4px_4px_0px_#0F172A] hover:shadow-[1px_1px_0px_#0F172A] hover:translate-x-[3px] hover:translate-y-[3px] transition-all uppercase tracking-wider text-sm"
                            >
                                Assinar Duo
                            </button>
                        </div>

                        {/* Plano Família (Destaque do Reino) */}
                        <div className="bg-[#3B82F6] text-[#F8FAFC] rounded-[2.5rem] p-8 md:p-10 border-[4px] border-[#0F172A] shadow-[10px_10px_0px_#0F172A] transform md:-translate-y-4 relative flex flex-col justify-between">
                            <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#0F172A] text-[#F8FAFC] border-2 border-[#F8FAFC] px-5 py-1.5 rounded-full text-xs font-black uppercase tracking-widest shadow-[3px_3px_0px_#0F172A]">
                                ⭐ {PLANS_CONFIG.familia.badge}
                            </div>
                            <div>
                                <span className="inline-block px-3.5 py-1 bg-[#0F172A] text-[#F8FAFC] text-xs font-black rounded-full mb-4 shadow-[2px_2px_0px_#0F172A]">
                                    👨‍👩‍👧‍👦 {PLANS_CONFIG.familia.profilesText}
                                </span>
                                <h3
                                    className="text-3xl font-black uppercase text-[#F8FAFC] mb-2"
                                    style={{
                                        WebkitTextStroke: '1px #0F172A',
                                        textShadow: '2px 2px 0px #0F172A',
                                    }}
                                >
                                    {PLANS_CONFIG.familia.name}
                                </h3>
                                <p className="text-xs font-bold text-[#F8FAFC]/90 mb-6">{PLANS_CONFIG.familia.description}</p>
                                <div className="flex items-baseline mb-6 bg-[#0F172A]/25 p-3 rounded-2xl border-2 border-[#0F172A]">
                                    <span className="text-5xl font-black text-[#F8FAFC]">R$ 27,90</span>
                                    <span className="text-[#E2E8F0] font-black ml-2">/mês</span>
                                </div>
                                <ul className="space-y-4 mb-8">
                                    {PLANS_CONFIG.familia.features.map((f, i) => (
                                        <li key={i} className="flex items-center text-[#F8FAFC] text-sm font-black">
                                            <span className="mr-3 bg-[#F8FAFC] text-[#0F172A] border-2 border-[#0F172A] rounded-full w-6 h-6 flex items-center justify-center text-xs font-black shadow-[2px_2px_0px_#0F172A]">✓</span> {f}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <button
                                onClick={() => handleOpenCardPayment('familia')}
                                className="w-full py-4 rounded-xl font-black bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#0F172A] border-[3px] border-[#0F172A] shadow-[5px_5px_0px_#0F172A] hover:shadow-[1px_1px_0px_#0F172A] hover:translate-x-[3px] hover:translate-y-[3px] transition-all text-lg uppercase tracking-wide"
                            >
                                Assinar Família →
                            </button>
                        </div>

                    </div>
                </div>
            </section>

            {/* Footer da Igreja Local */}
            <footer className="bg-[#0F172A] text-[#F8FAFC] py-12 border-t-[4px] border-[#0F172A]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
                    <div className="flex items-center gap-3">
                        <span className="text-3xl">📖</span>
                        <div>
                            <span className="font-black text-xl tracking-tight text-[#F8FAFC] uppercase block">
                                FILIF <span className="text-[#3B82F6]">BIBLE+</span>
                            </span>
                            <span className="text-xs text-[#E2E8F0]/70 font-semibold">
                                Edificando lares e igrejas através da Palavra viva de Deus.
                            </span>
                        </div>
                    </div>
                    <div className="text-center md:text-right text-xs text-[#E2E8F0]/60 font-bold space-y-1">
                        <p>© 2026 Filif Bible+. Todos os direitos reservados para o Reino.</p>
                        <p className="text-[11px] text-[#3B82F6]">Solus Christus • Sola Scriptura • Sola Gratia</p>
                    </div>
                </div>
            </footer>

            {/* Card Payment Modal */}
            {showCardPayment && selectedPlan && (
                <CardPaymentModal
                    planId={selectedPlan}
                    planName={PLANS_CONFIG[selectedPlan].name}
                    planPrice={PLANS_CONFIG[selectedPlan].price}
                    onSuccess={handleSubscriptionSuccess}
                    onError={handleSubscriptionError}
                    onCancel={handleCancelCardPayment}
                />
            )}

            {/* Modal de Gerenciamento e Cancelamento de Assinatura */}
            {showSubscriptionModal && (
                <SubscriptionManageModal
                    accountId={loggedUserId || undefined}
                    onClose={() => setShowSubscriptionModal(false)}
                    onChangePlan={(newPlanId) => {
                        setShowSubscriptionModal(false);
                        handleOpenCardPayment(newPlanId);
                    }}
                    onStatusChange={loadLoggedSubscription}
                />
            )}
        </div>
    );
};

export default LandingPage;
