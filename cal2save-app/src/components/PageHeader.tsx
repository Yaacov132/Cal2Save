'use client';

import React from 'react';
import UnifiedHeader, { UnifiedHeaderProps } from './UnifiedHeader';

export interface PageHeaderProps extends UnifiedHeaderProps {
  title: string;
}

export default function PageHeader(props: PageHeaderProps) {
  return <UnifiedHeader {...props} />;
}
