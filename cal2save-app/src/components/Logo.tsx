'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  asLink?: boolean;
}

export default function Logo({ className = '', size = 'md', asLink = true }: LogoProps) {
  const router = useRouter();
  const sizeClasses = {
    sm: 'text-lg',
    md: 'text-xl',
    lg: 'text-xl sm:text-2xl',
    xl: 'text-4xl sm:text-5xl',
  };

  const content = (
    <span 
      className={`inline-flex items-center font-bold tracking-tight select-none ${sizeClasses[size]} ${className}`} 
      style={{ fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' }}
      dir="ltr"
    >
      <span style={{ color: '#2E8B57' }}>Cal</span>
      <span style={{ color: '#111111' }}>2</span>
      <span style={{ color: '#1565C0' }}>Save</span>
    </span>
  );

  if (asLink) {
    return (
      <Link 
        href="/" 
        prefetch={false}
        onClick={(e) => {
          e.preventDefault();
          const prevPath = typeof window !== 'undefined' ? window.location.pathname : '';
          router.push('/');
          setTimeout(() => {
            if (typeof window !== 'undefined' && window.location.pathname === prevPath && prevPath !== '/') {
              window.location.href = '/';
            }
          }, 280);
        }}
        className="inline-flex items-center hover:opacity-95 transition-opacity"
      >
        {content}
      </Link>
    );
  }

  return content;
}
