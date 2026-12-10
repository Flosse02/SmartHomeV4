'use client';

import { StyledButton } from '@/components/form/styledButton';
import { GoogleIcon } from '@/lib/icons';
import { useState } from 'react';
import { onLocalhost, useGoogleAccount } from '@/hooks/useGoogleAccount';

// The calendar's Google account is held by the server and shared by every
// screen. Signing in opens http://localhost:3000/signin, so it only works in a
// browser running on the Pi itself.
export default function GoogleAuthButton() {
  const { account, signIn, signOut } = useGoogleAccount();
  const [isPopupOpen, setIsPopupOpen] = useState(false);

  if (!account) {
    return <StyledButton placeholder="Loading..." disabled />;
  }

  if (account.connected) {
    const userName = account.name || account.email?.split('@')[0] || 'Google';
    return (
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
        <span>Signed in as {userName}</span>
        <StyledButton colour={"red"} placeholder="Sign Out" onPress={() => void signOut()} />
      </div>
    );
  }

  const open = async () => {
    setIsPopupOpen(true);
    await signIn();
    setIsPopupOpen(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'center' }}>
      <StyledButton
        placeholder={
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <GoogleIcon />
            {isPopupOpen ? 'Opening popup...' : 'Sign in with Google'}
          </div>
        }
        onPress={() => void open()}
        disabled={isPopupOpen}
      />
      {!onLocalhost() && (
        <span style={{ fontSize: '12px', opacity: 0.7, textAlign: 'center' }}>
          Sign-in only works on the Pi&apos;s own screen.
        </span>
      )}
    </div>
  );
}
