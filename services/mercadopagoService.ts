/**
 * Serviço de integração com Mercado Pago - Assinaturas Recorrentes
 * Gerencia criação de card tokens e assinaturas usando Preapproval API
 */

import { SubscriptionPlan, CardData } from '../types';

export type { SubscriptionPlan, CardData };

// Planos locais com metadados
export const PLAN_METADATA: Record<string, Omit<SubscriptionPlan, 'id'>> = {
  essencial: {
    name: 'Essencial',
    price: 12.90,
    interval: 'monthly',
    description: '1 Perfil individual com acesso completo'
  },
  duo: {
    name: 'Duo',
    price: 19.90,
    interval: 'monthly',
    description: 'Até 2 perfis para casal ou irmãos'
  },
  familia: {
    name: 'Família',
    price: 27.90,
    interval: 'monthly',
    description: 'Até 4 perfis para toda a família'
  }
};

class MercadoPagoService {
  private publicKey: string;
  private mp: any;

  constructor() {
    this.publicKey = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY || '';
    console.log('🔧 MercadoPago Service initialized. Has public key:', !!this.publicKey);
  }

  /**
   * Retorna os planos disponíveis — buscados do backend (IDs sempre atuais)
   */
  async getPlans(): Promise<{ success: boolean; plans: Record<string, any> }> {
    try {
      const response = await fetch('/api/plans');
      if (!response.ok) throw new Error('Falha ao buscar planos');
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('❌ Erro ao buscar planos:', error);
      return { success: false, plans: {} };
    }
  }

  /**
   * Carrega e inicializa SDK do Mercado Pago
   */
  async loadSDK(): Promise<void> {
    if (this.mp) return;

    return new Promise((resolve, reject) => {
      if (document.getElementById('mercadopago-sdk')) {
        this.initializeMercadoPago();
        resolve();
        return;
      }

      const script = document.createElement('script');
      script.id = 'mercadopago-sdk';
      script.src = 'https://sdk.mercadopago.com/js/v2';
      script.async = true;

      script.onload = () => {
        try {
          this.initializeMercadoPago();
          resolve();
        } catch (error) {
          reject(error);
        }
      };

      script.onerror = () => reject(new Error('Falha ao carregar SDK do Mercado Pago'));
      document.body.appendChild(script);
    });
  }

  /**
   * Inicializa instância do Mercado Pago
   */
  private initializeMercadoPago(): void {
    if (typeof window !== 'undefined' && (window as any).MercadoPago) {
      this.mp = new (window as any).MercadoPago(this.publicKey, {
        locale: 'pt-BR'
      });
      console.log('✅ Mercado Pago SDK inicializado');
    }
  }

  /**
   * Cria token do cartão usando SDK v2
   */
  async createCardToken(cardData: CardData): Promise<string | null> {
    try {
      await this.loadSDK();
      
      if (!this.mp) {
        throw new Error('SDK do Mercado Pago não inicializado');
      }

      console.log('💳 Criando card token...');

      const response = await this.mp.createCardToken({
        cardNumber: cardData.cardNumber.replace(/\s/g, ''),
        cardholderName: cardData.cardholderName,
        cardExpirationMonth: cardData.expirationMonth,
        cardExpirationYear: cardData.expirationYear,
        securityCode: cardData.securityCode,
        identificationType: cardData.identificationType,
        identificationNumber: cardData.identificationNumber.replace(/[.\-]/g, ''),
      });

      if (response && response.id) {
        console.log('✅ Card token criado:', response.id);
        return response.id;
      } else {
        console.error('❌ Erro ao criar card token:', response);
        return null;
      }
    } catch (error) {
      console.error('❌ Erro ao criar card token:', error);
      return null;
    }
  }

  /**
   * Cria assinatura recorrente
   */
  async createSubscription({
    userId,
    userEmail,
    planId,
    cardTokenId,
    termsAcceptedVersion,
    privacyAcceptedVersion
  }: {
    userId: string;
    userEmail: string;
    planId: string;
    cardTokenId: string;
    termsAcceptedVersion?: string;
    privacyAcceptedVersion?: string;
  }): Promise<{ success: boolean; subscription?: any; error?: string }> {
    try {
      if (!planId) {
        return { success: false, error: 'ID do plano não informado' };
      }

      console.log('📦 Criando assinatura:', { userId, userEmail, planId });

      const response = await fetch('/api/subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          payer_email: userEmail,
          plan_id: planId,
          card_token_id: cardTokenId,
          terms_accepted_version: termsAcceptedVersion,
          privacy_accepted_version: privacyAcceptedVersion
        })
      });

      if (!response.ok) {
        const error = await response.json();
        return { success: false, error: error.details || error.error || 'Erro ao criar assinatura' };
      }

      const data = await response.json();
      console.log('✅ Assinatura criada:', data.subscription);
      
      return { success: true, subscription: data.subscription };
    } catch (error: any) {
      console.error('❌ Erro ao criar assinatura:', error);
      return { success: false, error: error.message || 'Erro ao processar assinatura' };
    }
  }

  /**
   * Verifica status de assinatura
   */
  async getSubscriptionStatus(userId: string): Promise<{
    isActive: boolean;
    plan?: string;
    status?: string;
  }> {
    try {
      const response = await fetch(`/api/subscription-status?userId=${userId}`);
      
      if (!response.ok) {
        throw new Error('Erro ao verificar status da assinatura');
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('❌ Erro ao verificar status:', error);
      return { isActive: false };
    }
  }
}

export default new MercadoPagoService();
