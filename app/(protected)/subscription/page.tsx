'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { createClient } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const SubscriptionCheckout = dynamic(() => import('@/components/SubscriptionCheckout'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 text-gray-500 dark:text-gray-400 font-medium">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600 mr-3"></div>
      Carregando checkout seguro...
    </div>
  ),
});

export default function SubscriptionPage() {
  const router = useRouter();
  const [userData, setUserData] = useState<{ id: string; email: string; hasTrialExpired: boolean } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.replace('/auth');
        return;
      }

      let hasTrialExpired = false;
      try {
        const res = await fetch('/api/subscription-status', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (res.ok) {
          const data = await res.json();
          hasTrialExpired = !!data.hasTrialExpired;
          if (data.isActive) {
            router.replace('/home');
            return;
          }
        }
      } catch (err) {
        console.error('Erro ao verificar status:', err);
      }

      setUserData({
        id: session.user.id,
        email: session.user.email || '',
        hasTrialExpired
      });
      setLoading(false);
    }

    loadUser();
  }, [router]);

  if (loading || !userData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 text-gray-500 dark:text-gray-400 font-medium">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600 mr-3"></div>
        Verificando informações da assinatura...
      </div>
    );
  }

  return (
    <SubscriptionCheckout
      userId={userData.id}
      userEmail={userData.email}
      hasTrialExpired={userData.hasTrialExpired}
      onSuccess={() => router.push('/home')}
    />
  );
}
