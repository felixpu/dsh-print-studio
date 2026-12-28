import React from 'react';

import App from './App.js';
import { NS, zh, en } from './i18n.js';

const PANEL_ID = 'batch-print';

export const inject = ['slots', 'locale'];

/** 左侧栏入口的装饰性打印机图标，继承宿主导航项的文字颜色。 */
function BatchPrintIcon({ size = 16 }) {
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
      style: { display: 'block', flex: 'none' },
    },
    React.createElement('path', { d: 'M7 8V4.5A1.5 1.5 0 0 1 8.5 3h7A1.5 1.5 0 0 1 17 4.5V8' }),
    React.createElement('rect', { x: '3.5', y: '8', width: '17', height: '10', rx: '2.5' }),
    React.createElement('path', { d: 'M7 14.5h10v5.5a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z', fill: 'var(--dsw-alias-bg-base)' }),
    React.createElement('path', { d: 'M7 14.5h10v5.5a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z' }),
    React.createElement('path', { d: 'M10 17.5h4M10 19.5h2.5' }),
    React.createElement('circle', { cx: '17', cy: '11.2', r: '0.8', fill: 'currentColor', stroke: 'none' }),
  );
}

export function apply(ctx) {
  const t = ctx.locale.bind(NS);
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-print-studio: dictionaries');

  // 与「自动化任务」同一个侧栏面板机制：sidebar 图标 id 对位 main 的 key。
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ t }),
  }, App));

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 12,
    locale: NS,
    label: () => t('panel.title'),
  }, BatchPrintIcon));
}
