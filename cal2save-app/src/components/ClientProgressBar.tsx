'use client';

import { AppProgressBar as ProgressBar } from 'next-nprogress-bar';

export default function ClientProgressBar() {
  return (
    <ProgressBar
      height="4px"
      color="#2563eb"
      options={{ showSpinner: false }}
      shallowRouting
    />
  );
}
