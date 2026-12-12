import { MercadoPagoConfig, PreApproval, PreApprovalPlan, Payment } from 'mercadopago';

const client = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN!,
});

export const preApproval     = new PreApproval(client);
export const preApprovalPlan = new PreApprovalPlan(client);
export const payment         = new Payment(client);

// IDs dos planos MP com 2 dias de trial (novos cadastros)
export const PLAN_EXTERNAL_REFS = {
  essencial: 'filif-bible-essencial-monthly-v1',
  duo:       'filif-bible-duo-monthly-v1',
  familia:   'filif-bible-familia-monthly-v5',
} as const;

// IDs dos planos MP sem trial (cobrança imediata)
export const PLAN_DIRECT_EXTERNAL_REFS = {
  essencial: 'filif-bible-essencial-monthly-v1-direct',
  duo:       'filif-bible-duo-monthly-v1-direct',
  familia:   'filif-bible-familia-monthly-v5-direct',
} as const;

export const PLAN_METADATA = {
  essencial: { 
    name: 'Essencial',  
    price: 12.90,  
    frequency: 'monthly' as const,
    maxProfiles: 1,
    description: '1 Perfil individual com acesso completo'
  },
  duo: { 
    name: 'Duo',        
    price: 19.90,  
    frequency: 'monthly' as const,
    maxProfiles: 2,
    description: 'Até 2 perfis para casal ou irmãos'
  },
  familia: { 
    name: 'Família',    
    price: 27.90,  
    frequency: 'monthly' as const,
    maxProfiles: 4,
    description: 'Até 4 perfis para toda a família'
  },
} as const;
