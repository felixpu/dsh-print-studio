import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import BaseInfoDialog from './BaseInfoDialog.jsx';
import {
  createEmptyBaseInfo,
  loadBaseInfo,
  makeBaseId,
  saveBaseInfo,
  setBaseDefaults,
  upsertPayee,
  upsertPayer,
} from './baseInfoStore.js';
import {
  PAYMENT_FIELDS,
  PAYMENT_PAGE_HEIGHT_PX,
  PAYMENT_PAGE_WIDTH_PX,
  buildPaymentPreviewHtml,
  buildPaymentPrintHtml,
  createEmptyPaymentValues,
  localTodayIso,
  paymentPrintFileName,
} from './paymentTemplate.js';

const PAY_TEXT = {
  zh: {
    title: '付款申请单',
    subtitle: '按 Excel 模板还原 · A4 纵向单页 · 基础资料自动回填',
    baseInfo: '基础资料',
    baseInfoTitle: '维护常用付款/收款单位与默认填写项',
    reset: '重置本单',
    resetTitle: '保留默认设置，清空付款理由、金额与已填签字',
    print: '打印申请单',
    printTitle: '生成打印稿并在新标签页打开，在打印稿中点击「打印 / 另存为 PDF」',
    storageWarning: '基础资料无法读取或保存，当前仅本次会话使用。',
    printOpened: '已在新标签页打开打印稿，请在新标签页点击「打印 / 另存为 PDF」。',
    printBlocked: '新标签页被拦截，已下载打印稿：{fileName}。打开下载的文件后点击「打印 / 另存为 PDF」。',
    printFailed: '无法打开打印稿：{reason}',
    unknownError: '未知错误',

    emptyInfoHint: '还没有常用资料：先填写下面的收款/付款信息，再点分组右上角「保存为常用…」，下次打开会自动回填。',
    formTitle: '填写申请单',
    formNote: '字段均可手工修改；留空项打印为空白',
    groupBill: '单据信息',
    groupPayee: '收款信息',
    groupPayeeHint: '收款单位信息',
    groupPayer: '付款信息',
    groupPayerHint: '付款单位信息',
    groupReason: '付款理由',
    groupSign: '签字栏',
    groupSignHint: '可留空，打印后由相关人员手签',

    fieldDepartment: '部门',
    fieldDate: '日期',
    fieldAmount: '金额',
    fieldPayeeSelect: '常用收款单位',
    fieldPayerSelect: '常用付款单位',
    fieldPayeeName: '收款单位',
    fieldPayeeBank: '开户银行',
    fieldPayeeBankAccount: '银行账号',
    fieldPayerName: '付款单位',
    fieldPayerTaxNo: '税号',
    fieldPayerAddressPhone: '地址电话',
    fieldReason: '付款理由',
    fieldCashier: '出纳',
    fieldGeneralManager: '总经理',
    fieldFinanceManager: '财务经理',
    fieldDepartmentHead: '部门负责人',
    fieldHandler: '经办人',

    noteBankAccount: '文本，保留前导零',
    noteAmount: '自由填写，不自动转大写',
    selectPayeePlaceholder: '选择常用收款单位（或手动填写）',
    selectPayerPlaceholder: '选择常用付款单位（或手动填写）',
    placeholderDepartment: '如：财务部',
    placeholderAmount: '如：人民币 12,345.67 元',
    placeholderPayeeName: '收款单位全称',
    placeholderPayeeBank: '开户银行全称',
    placeholderPayeeBankAccount: '银行账号',
    placeholderPayerName: '付款单位全称',
    placeholderPayerTaxNo: '纳税人识别号',
    placeholderPayerAddressPhone: '地址与联系电话',
    placeholderReason: '填写付款事由、合同/发票信息等',
    placeholderSignature: '可留空',
    placeholderHandler: '经办人姓名',

    savePayee: '保存为常用收款单位',
    savePayer: '保存为常用付款单位',
    savedPayee: '已保存为常用收款单位',
    savedPayer: '已保存为常用付款单位',
    saveFailed: '保存失败：{reason}',
    payeeNameRequired: '请先填写收款单位名称',
    payerNameRequired: '请先填写付款单位名称',

    previewTitle: '打印预览',
    previewMeta: 'A4 · 纵向 · 单页',
    previewNote: '预览与打印稿使用同一份模板，只读显示。',
    previewFrameTitle: '付款申请单预览',

    /* 基础资料弹窗 */
    infoModalTitle: '基础资料',
    infoModalSubtitle: '维护常用付款/收款单位与默认填写项；资料仅保存在本机浏览器。',
    infoDefaultsTitle: '默认填写设置',
    infoDefaultsNote: '下次打开自动回填（日期仍为当天）',
    infoDefaultPayer: '默认付款单位',
    infoDefaultPayee: '默认收款单位',
    infoDefaultDepartment: '默认部门',
    infoDefaultHandler: '默认经办人',
    infoDefaultNone: '不设默认',
    infoDefaultsSave: '保存默认设置',
    infoDefaultsSaved: '默认设置已保存',
    infoUnitsTitle: '常用单位',
    infoSearchPlaceholder: '搜索单位名称、税号、开户行或账号…',
    infoSearchClear: '清空搜索',
    infoPayersTitle: '付款单位',
    infoPayeesTitle: '收款单位',
    infoAddPayer: '新增付款单位',
    infoAddPayee: '新增收款单位',
    infoEdit: '编辑',
    infoSetDefault: '设为默认',
    infoDefaultBadge: '默认',
    infoDelete: '删除',
    infoSave: '保存',
    infoCancel: '取消',
    infoEditPayerTitle: '编辑付款单位',
    infoEditPayeeTitle: '编辑收款单位',
    infoNewPayerTitle: '新增付款单位',
    infoNewPayeeTitle: '新增收款单位',
    infoFieldName: '单位名称',
    infoFieldTaxNo: '税号',
    infoFieldAddressPhone: '地址电话',
    infoFieldBank: '开户银行',
    infoFieldBankAccount: '银行账号',
    infoNoPayer: '暂无常用付款单位',
    infoNoPayee: '暂无常用收款单位',
    infoNoMatch: '没有匹配的基础资料',
    infoFooterNote: '资料只保存在本机浏览器，不会上传。',
    infoClose: '关闭',
    infoDeleted: '已删除「{name}」',
    infoDefaultSet: '已将「{name}」设为默认',
    infoSavedEntity: '已保存「{name}」',
    infoSaveFailedFallback: '保存失败，请稍后重试',
    infoEditAria: '编辑{kind}「{name}」',
    infoDefaultAria: '将{kind}「{name}」设为默认',
    infoDeleteAria: '删除{kind}「{name}」',
    infoKindPayer: '付款单位',
    infoKindPayee: '收款单位',
  },
  en: {
    title: 'Payment request',
    subtitle: 'Recreated from the Excel template · A4 portrait, one page · Auto-filled from saved details',
    baseInfo: 'Base info',
    baseInfoTitle: 'Manage saved payers/payees and default fields',
    reset: 'Reset form',
    resetTitle: 'Keep defaults and clear reason, amount and signatures',
    print: 'Print request',
    printTitle: 'Generate the print sheet in a new tab; click “Print / Save as PDF” there',
    storageWarning: 'Base info cannot be read or saved; it will only work for this session.',
    printOpened: 'The print sheet opened in a new tab. Click “Print / Save as PDF” there.',
    printBlocked: 'The new tab was blocked, so the print sheet was downloaded: {fileName}. Open it and click “Print / Save as PDF”.',
    printFailed: 'Could not open the print sheet: {reason}',
    unknownError: 'Unknown error',

    emptyInfoHint: 'No saved details yet: fill in the payee/payer fields below, then use “Save as common…” on the right side of each group and they will be restored next time.',
    formTitle: 'Fill in the request',
    formNote: 'Every field can be edited; empty fields print blank',
    groupBill: 'Document details',
    groupPayee: 'Payee',
    groupPayeeHint: 'Payee information',
    groupPayer: 'Payer',
    groupPayerHint: 'Payer information',
    groupReason: 'Payment reason',
    groupSign: 'Signatures',
    groupSignHint: 'Leave blank to sign by hand after printing',

    fieldDepartment: 'Department',
    fieldDate: 'Date',
    fieldAmount: 'Amount',
    fieldPayeeSelect: 'Saved payee',
    fieldPayerSelect: 'Saved payer',
    fieldPayeeName: 'Payee',
    fieldPayeeBank: 'Bank',
    fieldPayeeBankAccount: 'Bank account',
    fieldPayerName: 'Payer',
    fieldPayerTaxNo: 'Tax ID',
    fieldPayerAddressPhone: 'Address & phone',
    fieldReason: 'Payment reason',
    fieldCashier: 'Cashier',
    fieldGeneralManager: 'General manager',
    fieldFinanceManager: 'Finance manager',
    fieldDepartmentHead: 'Department head',
    fieldHandler: 'Handler',

    noteBankAccount: 'Text, leading zeros kept',
    noteAmount: 'Free text, no automatic uppercase amount',
    selectPayeePlaceholder: 'Choose a saved payee (or type manually)',
    selectPayerPlaceholder: 'Choose a saved payer (or type manually)',
    placeholderDepartment: 'e.g. Finance',
    placeholderAmount: 'e.g. CNY 12,345.67',
    placeholderPayeeName: 'Full payee name',
    placeholderPayeeBank: 'Full bank name',
    placeholderPayeeBankAccount: 'Bank account number',
    placeholderPayerName: 'Full payer name',
    placeholderPayerTaxNo: 'Tax identification number',
    placeholderPayerAddressPhone: 'Address and phone',
    placeholderReason: 'Purpose, contract or invoice details',
    placeholderSignature: 'Leave blank',
    placeholderHandler: 'Handler name',

    savePayee: 'Save as common payee',
    savePayer: 'Save as common payer',
    savedPayee: 'Saved as a common payee',
    savedPayer: 'Saved as a common payer',
    saveFailed: 'Save failed: {reason}',
    payeeNameRequired: 'Enter the payee name first',
    payerNameRequired: 'Enter the payer name first',

    previewTitle: 'Print preview',
    previewMeta: 'A4 · Portrait · 1 page',
    previewNote: 'Preview and printout share the same template; shown read-only.',
    previewFrameTitle: 'Payment request preview',

    infoModalTitle: 'Base info',
    infoModalSubtitle: 'Maintain saved payers/payees and default fields. Data stays in this browser.',
    infoDefaultsTitle: 'Default values',
    infoDefaultsNote: 'Restored next time (date is always today)',
    infoDefaultPayer: 'Default payer',
    infoDefaultPayee: 'Default payee',
    infoDefaultDepartment: 'Default department',
    infoDefaultHandler: 'Default handler',
    infoDefaultNone: 'No default',
    infoDefaultsSave: 'Save defaults',
    infoDefaultsSaved: 'Defaults saved',
    infoUnitsTitle: 'Saved parties',
    infoSearchPlaceholder: 'Search name, tax ID, bank or account…',
    infoSearchClear: 'Clear search',
    infoPayersTitle: 'Payers',
    infoPayeesTitle: 'Payees',
    infoAddPayer: 'Add payer',
    infoAddPayee: 'Add payee',
    infoEdit: 'Edit',
    infoSetDefault: 'Set default',
    infoDefaultBadge: 'Default',
    infoDelete: 'Delete',
    infoSave: 'Save',
    infoCancel: 'Cancel',
    infoEditPayerTitle: 'Edit payer',
    infoEditPayeeTitle: 'Edit payee',
    infoNewPayerTitle: 'New payer',
    infoNewPayeeTitle: 'New payee',
    infoFieldName: 'Name',
    infoFieldTaxNo: 'Tax ID',
    infoFieldAddressPhone: 'Address & phone',
    infoFieldBank: 'Bank',
    infoFieldBankAccount: 'Bank account',
    infoNoPayer: 'No saved payers yet',
    infoNoPayee: 'No saved payees yet',
    infoNoMatch: 'No matching entries',
    infoFooterNote: 'Saved only in this browser; never uploaded.',
    infoClose: 'Close',
    infoDeleted: 'Deleted “{name}”',
    infoDefaultSet: 'Set “{name}” as default',
    infoSavedEntity: 'Saved “{name}”',
    infoSaveFailedFallback: 'Could not save; please try again',
    infoEditAria: 'Edit {kind} “{name}”',
    infoDefaultAria: 'Set {kind} “{name}” as default',
    infoDeleteAria: 'Delete {kind} “{name}”',
    infoKindPayer: 'payer',
    infoKindPayee: 'payee',
  },
};

function errorText(error, fallback) {
  if (error && typeof error.message === 'string' && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return fallback;
}

function formatText(template, vars) {
  let text = String(template || '');
  for (const key of Object.keys(vars || {})) {
    text = text.split(`{${key}}`).join(String(vars[key] === undefined || vars[key] === null ? '' : vars[key]));
  }
  return text;
}

function localStorageAvailable() {
  try {
    const storage = globalThis.localStorage;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') return false;
    return true;
  } catch {
    return false;
  }
}

function BannerIcon({ type }) {
  if (type === 'success') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="8.6" />
        <path d="m8.4 12.2 2.5 2.5 4.7-5.1" />
      </svg>
    );
  }
  if (type === 'warn' || type === 'error') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M10.3 5.3 3.2 17.9A1.9 1.9 0 0 0 4.8 20.8h14.4a1.9 1.9 0 0 0 1.6-2.9L13.7 5.3a2 2 0 0 0-3.4 0z" />
        <path d="M12 10v4.2" />
        <circle cx="12" cy="17" r=".75" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 10.6v5.2" />
      <circle cx="12" cy="7.6" r=".8" fill="currentColor" stroke="none" />
    </svg>
  );
}

function PaymentIcon(props) {
  const size = props && props.size ? props.size : 20;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6.5 3.5h8l3.5 3.5v13a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-16a.5.5 0 0 1 .5-.5z" />
      <path d="M14.5 3.5V7H18" />
      <path d="M9 11h6M9 14.5h6M9 18h3.5" />
    </svg>
  );
}

function EyeIcon(props) {
  const size = props && props.size ? props.size : 15;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M2.6 12S6.1 5.6 12 5.6 21.4 12 21.4 12 17.9 18.4 12 18.4 2.6 12 2.6 12z" />
      <circle cx="12" cy="12" r="2.7" />
    </svg>
  );
}

function InfoIcon(props) {
  const size = props && props.size ? props.size : 22;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 10.6v5.2" />
      <circle cx="12" cy="7.6" r=".8" fill="currentColor" stroke="none" />
    </svg>
  );
}

function PrinterIcon(props) {
  const size = props && props.size ? props.size : 16;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M7 8V4.6A1.6 1.6 0 0 1 8.6 3h6.8A1.6 1.6 0 0 1 17 4.6V8" />
      <rect x="3.5" y="8" width="17" height="9.2" rx="2.2" />
      <path d="M7 13.6h10V20a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z" />
      <path d="M10 16.6h4M10 18.9h2.6" />
      <circle cx="17" cy="11" r=".8" fill="currentColor" stroke="none" />
    </svg>
  );
}

function AddressBookIcon(props) {
  const size = props && props.size ? props.size : 16;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M9 3.5v17" />
      <path d="M12 8.5h4M12 12h4M12 15.5h2.6" />
    </svg>
  );
}

function ResetIcon(props) {
  const size = props && props.size ? props.size : 16;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4.8v4h4" />
    </svg>
  );
}

function EditIcon(props) {
  const size = props && props.size ? props.size : 13;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4.5 19.5h4l10-10a2.1 2.1 0 0 0-3-3l-10 10z" />
      <path d="m13.5 7.5 3 3" />
    </svg>
  );
}

function SaveIcon(props) {
  const size = props && props.size ? props.size : 13;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M5 4.5h11l3 3v12a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-15a.5.5 0 0 1 .5-.5z" />
      <path d="M8 4.5v5h7v-5M8 20v-6h8v6" />
    </svg>
  );
}

export default function PaymentRequestTool({ lang = 'zh', active = true }) {
  const langKey = lang === 'en' ? 'en' : 'zh';
  const text = PAY_TEXT[langKey];
  const [values, setValues] = useState(() => createEmptyPaymentValues(localTodayIso()));
  const [baseInfo, setBaseInfo] = useState(() => createEmptyBaseInfo());
  const [baseInfoReady, setBaseInfoReady] = useState(false);
  const [storageIssue, setStorageIssue] = useState(null);
  const [selectedPayeeId, setSelectedPayeeId] = useState('');
  const [selectedPayerId, setSelectedPayerId] = useState('');
  const [payeeHint, setPayeeHint] = useState(null);
  const [payerHint, setPayerHint] = useState(null);
  const [printStatus, setPrintStatus] = useState(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [previewScale, setPreviewScale] = useState(0.5);

  const pageRef = useRef(null);
  const previewWrapRef = useRef(null);
  const infoBtnRef = useRef(null);
  const downloadRef = useRef(null);
  const wasInfoOpenRef = useRef(false);
  const downloadUrlsRef = useRef([]);

  function setField(field, value) {
    setValues((prev) => ({ ...prev, [field]: value }));
  }

  function applyInfoDefaults(info, fillOnlyEmpty = true) {
    const payer = info.payers.find((item) => item.id === info.defaults.payerId);
    const payee = info.payees.find((item) => item.id === info.defaults.payeeId);
    setSelectedPayerId(payer ? payer.id : '');
    setSelectedPayeeId(payee ? payee.id : '');
    setValues((prev) => ({
      ...prev,
      department: !fillOnlyEmpty || !prev.department ? (info.defaults.department || '') : prev.department,
      signHandler: !fillOnlyEmpty || !prev.signHandler ? (info.defaults.handler || '') : prev.signHandler,
      payerName: !fillOnlyEmpty || !prev.payerName ? (payer ? payer.name : '') : prev.payerName,
      payerTaxNo: !fillOnlyEmpty || !prev.payerTaxNo ? (payer ? payer.taxNo : '') : prev.payerTaxNo,
      payerAddressPhone: !fillOnlyEmpty || !prev.payerAddressPhone ? (payer ? payer.addressPhone : '') : prev.payerAddressPhone,
      payeeName: !fillOnlyEmpty || !prev.payeeName ? (payee ? payee.name : '') : prev.payeeName,
      payeeBank: !fillOnlyEmpty || !prev.payeeBank ? (payee ? payee.bank : '') : prev.payeeBank,
      payeeBankAccount: !fillOnlyEmpty || !prev.payeeBankAccount ? (payee ? payee.bankAccount : '') : prev.payeeBankAccount,
    }));
  }

  function clearDownloadUrls() {
    const list = downloadUrlsRef.current;
    for (const item of list) {
      if (item && item.timer) clearTimeout(item.timer);
      if (item && item.url) {
        try {
          URL.revokeObjectURL(item.url);
        } catch {
          /* ignore */
        }
      }
    }
    downloadUrlsRef.current = [];
  }

  useEffect(() => {
    let info = createEmptyBaseInfo();
    let storageProblem = false;
    if (!localStorageAvailable()) storageProblem = true;
    try {
      info = loadBaseInfo();
    } catch {
      storageProblem = true;
      info = createEmptyBaseInfo();
    }
    setBaseInfo(info);
    setBaseInfoReady(true);
    if (storageProblem) setStorageIssue('');
    applyInfoDefaults(info);

    return () => {
      clearDownloadUrls();
    };
    // 仅挂载时加载一次基础资料；tool 切换使用 hidden 保留会话内状态。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 选中的常用单位被删除后，清掉选择态（已填写字段保持不动）。
  useEffect(() => {
    if (selectedPayerId && !baseInfo.payers.some((item) => item.id === selectedPayerId)) setSelectedPayerId('');
  }, [baseInfo.payers, selectedPayerId]);
  useEffect(() => {
    if (selectedPayeeId && !baseInfo.payees.some((item) => item.id === selectedPayeeId)) setSelectedPayeeId('');
  }, [baseInfo.payees, selectedPayeeId]);

  // 基础资料弹窗打开时让背景 inert，关闭后恢复焦点到「基础资料」按钮。
  useEffect(() => {
    const page = pageRef.current;
    if (infoOpen) {
      if (page) {
        try {
          page.inert = true;
        } catch {
          /* ignore */
        }
        page.setAttribute('aria-hidden', 'true');
      }
      return;
    }
    if (page) {
      try {
        page.inert = false;
      } catch {
        /* ignore */
      }
      page.removeAttribute('aria-hidden');
    }
    if (wasInfoOpenRef.current) {
      wasInfoOpenRef.current = false;
      const trigger = infoBtnRef.current;
      if (trigger && typeof trigger.focus === 'function') {
        try {
          trigger.focus({ preventScroll: true });
        } catch {
          try {
            trigger.focus();
          } catch {
            /* ignore */
          }
        }
      }
    }
  }, [infoOpen]);

  // 预览纸张按容器宽度等比缩放（隐藏时宽度为 0，显示后由 active / ResizeObserver 重新计算）。
  useLayoutEffect(() => {
    const box = previewWrapRef.current;
    if (!box) return undefined;
    const update = () => {
      const width = box.clientWidth;
      if (width > 0) setPreviewScale(width / PAYMENT_PAGE_WIDTH_PX);
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(box);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [active]);

  const previewHtml = useMemo(
    () => buildPaymentPreviewHtml(values, { lang: langKey }),
    [values, langKey],
  );

  function persistBaseInfo(nextInfo) {
    try {
      const saved = saveBaseInfo(nextInfo);
      setBaseInfo(saved);
      setStorageIssue(null);
      return { ok: true, info: saved };
    } catch (error) {
      const reason = errorText(error, text.infoSaveFailedFallback);
      setStorageIssue(reason);
      return { ok: false, error: reason };
    }
  }

  function openInfoDialog() {
    setPrintStatus(null);
    wasInfoOpenRef.current = true;
    setInfoOpen(true);
  }

  function closeInfoDialog() {
    setInfoOpen(false);
  }

  function handleSelectPayee(event) {
    const id = event.target.value;
    setSelectedPayeeId(id);
    setPayeeHint(null);
    const record = baseInfo.payees.find((item) => item.id === id);
    if (record) {
      setValues((prev) => ({
        ...prev,
        payeeName: record.name || '',
        payeeBank: record.bank || '',
        payeeBankAccount: record.bankAccount || '',
      }));
    }
  }

  function handleSelectPayer(event) {
    const id = event.target.value;
    setSelectedPayerId(id);
    setPayerHint(null);
    const record = baseInfo.payers.find((item) => item.id === id);
    if (record) {
      setValues((prev) => ({
        ...prev,
        payerName: record.name || '',
        payerTaxNo: record.taxNo || '',
        payerAddressPhone: record.addressPhone || '',
      }));
    }
  }

  function handleSavePayeeCommon() {
    const name = values.payeeName.trim();
    if (!name) {
      setPayeeHint({ type: 'error', text: text.payeeNameRequired });
      return;
    }
    const existing = (selectedPayeeId && baseInfo.payees.find((item) => item.id === selectedPayeeId))
      || baseInfo.payees.find((item) => item.name === name);
    const targetId = existing ? existing.id : makeBaseId('payee');
    let next;
    try {
      next = upsertPayee(baseInfo, {
        id: targetId,
        name,
        bank: values.payeeBank.trim(),
        bankAccount: values.payeeBankAccount.trim(),
      });
    } catch (error) {
      setPayeeHint({ type: 'error', text: formatText(text.saveFailed, { reason: errorText(error, text.infoSaveFailedFallback) }) });
      return;
    }
    const result = persistBaseInfo(next);
    if (!result.ok) {
      setPayeeHint({ type: 'error', text: formatText(text.saveFailed, { reason: result.error || text.infoSaveFailedFallback }) });
      return;
    }
    setSelectedPayeeId(targetId);
    setPayeeHint({ type: 'success', text: text.savedPayee });
  }

  function handleSavePayerCommon() {
    const name = values.payerName.trim();
    if (!name) {
      setPayerHint({ type: 'error', text: text.payerNameRequired });
      return;
    }
    const existing = (selectedPayerId && baseInfo.payers.find((item) => item.id === selectedPayerId))
      || baseInfo.payers.find((item) => item.name === name);
    const targetId = existing ? existing.id : makeBaseId('payer');
    let next;
    try {
      next = upsertPayer(baseInfo, {
        id: targetId,
        name,
        taxNo: values.payerTaxNo.trim(),
        addressPhone: values.payerAddressPhone.trim(),
      });
    } catch (error) {
      setPayerHint({ type: 'error', text: formatText(text.saveFailed, { reason: errorText(error, text.infoSaveFailedFallback) }) });
      return;
    }
    const result = persistBaseInfo(next);
    if (!result.ok) {
      setPayerHint({ type: 'error', text: formatText(text.saveFailed, { reason: result.error || text.infoSaveFailedFallback }) });
      return;
    }
    setSelectedPayerId(targetId);
    setPayerHint({ type: 'success', text: text.savedPayer });
  }

  function handleReset() {
    const info = baseInfo;
    const payer = info.payers.find((item) => item.id === info.defaults.payerId);
    const payee = info.payees.find((item) => item.id === info.defaults.payeeId);
    const fresh = createEmptyPaymentValues(localTodayIso());
    setValues({
      ...fresh,
      department: info.defaults.department || '',
      signHandler: info.defaults.handler || '',
      payerName: payer ? payer.name : '',
      payerTaxNo: payer ? payer.taxNo : '',
      payerAddressPhone: payer ? payer.addressPhone : '',
      payeeName: payee ? payee.name : '',
      payeeBank: payee ? payee.bank : '',
      payeeBankAccount: payee ? payee.bankAccount : '',
    });
    setSelectedPayerId(payer ? payer.id : '');
    setSelectedPayeeId(payee ? payee.id : '');
    setPayeeHint(null);
    setPayerHint(null);
    setPrintStatus(null);
  }

  function resolveDefaultsForPrint() {
    const payerName = values.payerName.trim();
    const payeeName = values.payeeName.trim();
    const selectedPayer = selectedPayerId
      ? baseInfo.payers.find((item) => item.id === selectedPayerId)
      : null;
    const selectedPayee = selectedPayeeId
      ? baseInfo.payees.find((item) => item.id === selectedPayeeId)
      : null;
    const payer = (selectedPayer && selectedPayer.name === payerName)
      ? selectedPayer
      : baseInfo.payers.find((item) => item.name === payerName);
    const payee = (selectedPayee && selectedPayee.name === payeeName)
      ? selectedPayee
      : baseInfo.payees.find((item) => item.name === payeeName);
    return {
      payerId: payer ? payer.id : '',
      payeeId: payee ? payee.id : '',
      department: values.department.trim(),
      handler: values.signHandler.trim(),
    };
  }

  function rememberDefaultsForPrint() {
    let nextInfo;
    try {
      nextInfo = setBaseDefaults(baseInfo, resolveDefaultsForPrint());
    } catch (error) {
      setStorageIssue(errorText(error, text.infoSaveFailedFallback));
      return;
    }
    try {
      const saved = saveBaseInfo(nextInfo);
      setBaseInfo(saved);
      setStorageIssue(null);
    } catch (error) {
      // 仅轻提示，不影响已打开/已下载的打印稿。
      setStorageIssue(errorText(error, text.infoSaveFailedFallback));
    }
  }

  function triggerHtmlDownload(html, fileName) {
    clearDownloadUrls();
    let url = null;
    try {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      url = URL.createObjectURL(blob);
      const anchor = downloadRef.current;
      if (!anchor) throw new Error(text.unknownError);
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      const timer = setTimeout(() => {
        const list = downloadUrlsRef.current;
        const index = list.findIndex((item) => item && item.url === url);
        if (index >= 0) {
          list.splice(index, 1);
          try {
            URL.revokeObjectURL(url);
          } catch {
            /* ignore */
          }
        }
      }, 60000);
      downloadUrlsRef.current.push({ url, timer });
      url = null;
    } catch (error) {
      if (url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
      }
      throw error;
    }
  }

  function handlePrint() {
    // 必须同步打开标签页，随后再生成 HTML 并写入，避免异步丢失用户手势。
    let printTab = null;
    try {
      printTab = window.open('', '_blank');
    } catch {
      printTab = null;
    }
    const html = buildPaymentPrintHtml(values, { lang: langKey });
    const fileName = paymentPrintFileName(values);

    let opened = false;
    if (printTab && !printTab.closed) {
      try {
        printTab.document.open();
        printTab.document.write(html);
        printTab.document.close();
        try {
          printTab.document.title = '付款申请单';
        } catch {
          /* ignore */
        }
        try {
          printTab.focus();
        } catch {
          /* ignore */
        }
        opened = true;
      } catch {
        opened = false;
        try {
          if (!printTab.closed) printTab.close();
        } catch {
          /* ignore */
        }
      }
    } else if (printTab) {
      try {
        if (!printTab.closed) printTab.close();
      } catch {
        /* ignore */
      }
    }

    if (opened) {
      setPrintStatus({ type: 'success', text: text.printOpened });
    } else {
      try {
        triggerHtmlDownload(html, fileName);
        setPrintStatus({ type: 'warn', text: formatText(text.printBlocked, { fileName }) });
      } catch (error) {
        const reason = errorText(error, text.unknownError);
        setPrintStatus({ type: 'error', text: formatText(text.printFailed, { reason }) });
      }
    }
    // 默认设置不阻止打印：同步更新并持久化；失败只显示非阻塞提示。
    rememberDefaultsForPrint();
  }

  const storageBanner = storageIssue === null
    ? ''
    : (storageIssue ? `${text.storageWarning} ${storageIssue}` : text.storageWarning);
  const infoEmpty = baseInfoReady && baseInfo.payers.length === 0 && baseInfo.payees.length === 0;

  return (
    <div className="tbox-payment">
      <div className="tbox-payment-page" ref={pageRef}>
        <header className="tbox-pay-header">
          <div className="tbox-pay-heading">
            <span className="tbox-pay-logo" aria-hidden="true"><PaymentIcon size={22} /></span>
            <div className="tbox-pay-title-wrap">
              <h1 className="tbox-pay-title">{text.title}</h1>
              <p className="tbox-pay-subtitle">{text.subtitle}</p>
            </div>
          </div>
          <div className="tbox-pay-actions">
            <button
              ref={infoBtnRef}
              type="button"
              className="bps-btn bps-btn-ghost"
              onClick={openInfoDialog}
              aria-haspopup="dialog"
              aria-label={text.baseInfo}
              title={text.baseInfoTitle}
            >
              <AddressBookIcon size={16} />
              <span>{text.baseInfo}</span>
            </button>
            <button
              type="button"
              className="bps-btn bps-btn-ghost"
              onClick={handleReset}
              title={text.resetTitle}
            >
              <ResetIcon size={15} />
              <span>{text.reset}</span>
            </button>
            <button
              type="button"
              className="bps-btn bps-btn-primary"
              onClick={handlePrint}
              title={text.printTitle}
            >
              <PrinterIcon size={16} />
              <span>{text.print}</span>
            </button>
          </div>
        </header>

        {storageBanner && (
          <div className="tbox-banner tbox-banner-warn" role="status" aria-live="polite">
            <span className="tbox-banner-icon"><BannerIcon type="warn" /></span>
            <span className="tbox-banner-text">{storageBanner}</span>
          </div>
        )}

        {printStatus && (
          <div
            className={`tbox-banner tbox-banner-${printStatus.type}`}
            role={printStatus.type === 'error' ? 'alert' : 'status'}
            aria-live={printStatus.type === 'error' ? 'assertive' : 'polite'}
            aria-atomic="true"
          >
            <span className="tbox-banner-icon"><BannerIcon type={printStatus.type} /></span>
            <span className="tbox-banner-text">{printStatus.text}</span>
          </div>
        )}

        <div className="tbox-pay-grid">
          <section className="tbox-card tbox-form-card" aria-labelledby="tbox-form-title">
            <div className="tbox-form-head">
              <h2 className="tbox-form-title" id="tbox-form-title">
                <span className="tbox-form-title-icon"><EditIcon size={16} /></span>
                <span>{text.formTitle}</span>
              </h2>
              <span className="tbox-form-note">{text.formNote}</span>
            </div>

            <div className="tbox-form-body">
              {infoEmpty && (
                <div className="tbox-empty-callout">
                  <span className="tbox-empty-callout-icon"><InfoIcon size={16} /></span>
                  <span>{text.emptyInfoHint}</span>
                </div>
              )}

              {/* 单据信息 */}
              <div className="tbox-group">
                <div className="tbox-group-head">
                  <h3 className="tbox-group-title">{text.groupBill}</h3>
                </div>
                <div className="tbox-form-grid">
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-department">
                      <span>{text.fieldDepartment}</span>
                    </label>
                    <input
                      id="tbox-pay-department"
                      type="text"
                      className="tbox-input"
                      value={values.department}
                      maxLength={PAYMENT_FIELDS.department.maxLength}
                      onChange={(event) => setField('department', event.target.value)}
                      placeholder={text.placeholderDepartment}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-date">
                      <span>{text.fieldDate}</span>
                    </label>
                    <input
                      id="tbox-pay-date"
                      type="date"
                      className="tbox-input tbox-input-nums"
                      value={values.date}
                      onChange={(event) => setField('date', event.target.value)}
                    />
                  </div>
                  <div className="tbox-field tbox-span-2">
                    <label className="tbox-label" htmlFor="tbox-pay-amount">
                      <span>{text.fieldAmount}</span>
                      <span className="tbox-label-note">{text.noteAmount}</span>
                    </label>
                    <input
                      id="tbox-pay-amount"
                      type="text"
                      className="tbox-input"
                      value={values.amount}
                      maxLength={PAYMENT_FIELDS.amount.maxLength}
                      onChange={(event) => setField('amount', event.target.value)}
                      placeholder={text.placeholderAmount}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                </div>
              </div>

              {/* 收款信息 */}
              <div className="tbox-group" aria-labelledby="tbox-payee-group-title">
                <div className="tbox-group-head">
                  <h3 className="tbox-group-title" id="tbox-payee-group-title">
                    {text.groupPayee}
                    <span className="tbox-group-hint">· {text.groupPayeeHint}</span>
                  </h3>
                  <div className="tbox-group-aside">
                    {payeeHint && (
                      <span
                        className={`tbox-save-status${payeeHint.type === 'error' ? ' is-error' : ''}`}
                        role={payeeHint.type === 'error' ? 'alert' : 'status'}
                        aria-live="polite"
                      >
                        {payeeHint.text}
                      </span>
                    )}
                    <button
                      type="button"
                      className="bps-btn bps-btn-ghost bps-btn-sm"
                      onClick={handleSavePayeeCommon}
                    >
                      <SaveIcon size={13} />
                      <span>{text.savePayee}</span>
                    </button>
                  </div>
                </div>
                <div className="tbox-form-grid">
                  <div className="tbox-field tbox-span-2">
                    <label className="tbox-label" htmlFor="tbox-pay-payee-select">
                      <span>{text.fieldPayeeSelect}</span>
                    </label>
                    <select
                      id="tbox-pay-payee-select"
                      className={`tbox-select${selectedPayeeId ? '' : ' tbox-select-empty'}`}
                      value={selectedPayeeId}
                      onChange={handleSelectPayee}
                    >
                      <option value="">{text.selectPayeePlaceholder}</option>
                      {baseInfo.payees.map((item) => (
                        <option key={item.id} value={item.id}>{item.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tbox-field tbox-span-2">
                    <label className="tbox-label" htmlFor="tbox-pay-payee-name">
                      <span>{text.fieldPayeeName}</span>
                    </label>
                    <input
                      id="tbox-pay-payee-name"
                      type="text"
                      className="tbox-input"
                      value={values.payeeName}
                      maxLength={PAYMENT_FIELDS.payeeName.maxLength}
                      onChange={(event) => setField('payeeName', event.target.value)}
                      placeholder={text.placeholderPayeeName}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-payee-bank">
                      <span>{text.fieldPayeeBank}</span>
                    </label>
                    <input
                      id="tbox-pay-payee-bank"
                      type="text"
                      className="tbox-input"
                      value={values.payeeBank}
                      maxLength={PAYMENT_FIELDS.payeeBank.maxLength}
                      onChange={(event) => setField('payeeBank', event.target.value)}
                      placeholder={text.placeholderPayeeBank}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-payee-account">
                      <span>{text.fieldPayeeBankAccount}</span>
                      <span className="tbox-label-note">{text.noteBankAccount}</span>
                    </label>
                    <input
                      id="tbox-pay-payee-account"
                      type="text"
                      className="tbox-input tbox-input-nums"
                      value={values.payeeBankAccount}
                      maxLength={PAYMENT_FIELDS.payeeBankAccount.maxLength}
                      onChange={(event) => setField('payeeBankAccount', event.target.value)}
                      placeholder={text.placeholderPayeeBankAccount}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                </div>
              </div>

              {/* 付款信息 */}
              <div className="tbox-group" aria-labelledby="tbox-payer-group-title">
                <div className="tbox-group-head">
                  <h3 className="tbox-group-title" id="tbox-payer-group-title">
                    {text.groupPayer}
                    <span className="tbox-group-hint">· {text.groupPayerHint}</span>
                  </h3>
                  <div className="tbox-group-aside">
                    {payerHint && (
                      <span
                        className={`tbox-save-status${payerHint.type === 'error' ? ' is-error' : ''}`}
                        role={payerHint.type === 'error' ? 'alert' : 'status'}
                        aria-live="polite"
                      >
                        {payerHint.text}
                      </span>
                    )}
                    <button
                      type="button"
                      className="bps-btn bps-btn-ghost bps-btn-sm"
                      onClick={handleSavePayerCommon}
                    >
                      <SaveIcon size={13} />
                      <span>{text.savePayer}</span>
                    </button>
                  </div>
                </div>
                <div className="tbox-form-grid">
                  <div className="tbox-field tbox-span-2">
                    <label className="tbox-label" htmlFor="tbox-pay-payer-select">
                      <span>{text.fieldPayerSelect}</span>
                    </label>
                    <select
                      id="tbox-pay-payer-select"
                      className={`tbox-select${selectedPayerId ? '' : ' tbox-select-empty'}`}
                      value={selectedPayerId}
                      onChange={handleSelectPayer}
                    >
                      <option value="">{text.selectPayerPlaceholder}</option>
                      {baseInfo.payers.map((item) => (
                        <option key={item.id} value={item.id}>{item.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tbox-field tbox-span-2">
                    <label className="tbox-label" htmlFor="tbox-pay-payer-name">
                      <span>{text.fieldPayerName}</span>
                    </label>
                    <input
                      id="tbox-pay-payer-name"
                      type="text"
                      className="tbox-input"
                      value={values.payerName}
                      maxLength={PAYMENT_FIELDS.payerName.maxLength}
                      onChange={(event) => setField('payerName', event.target.value)}
                      placeholder={text.placeholderPayerName}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-payer-taxno">
                      <span>{text.fieldPayerTaxNo}</span>
                    </label>
                    <input
                      id="tbox-pay-payer-taxno"
                      type="text"
                      className="tbox-input tbox-input-nums"
                      value={values.payerTaxNo}
                      maxLength={PAYMENT_FIELDS.payerTaxNo.maxLength}
                      onChange={(event) => setField('payerTaxNo', event.target.value)}
                      placeholder={text.placeholderPayerTaxNo}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-payer-address">
                      <span>{text.fieldPayerAddressPhone}</span>
                    </label>
                    <textarea
                      id="tbox-pay-payer-address"
                      className="tbox-textarea"
                      rows={2}
                      value={values.payerAddressPhone}
                      maxLength={PAYMENT_FIELDS.payerAddressPhone.maxLength}
                      onChange={(event) => setField('payerAddressPhone', event.target.value)}
                      placeholder={text.placeholderPayerAddressPhone}
                      spellCheck={false}
                    />
                  </div>
                </div>
              </div>

              {/* 付款理由 */}
              <div className="tbox-group">
                <div className="tbox-group-head">
                  <h3 className="tbox-group-title">{text.groupReason}</h3>
                  <span className="tbox-group-hint">
                    {values.reason.length}/{PAYMENT_FIELDS.reason.maxLength}
                  </span>
                </div>
                <div className="tbox-field">
                  <label className="tbox-label" htmlFor="tbox-pay-reason">
                    <span>{text.fieldReason}</span>
                  </label>
                  <textarea
                    id="tbox-pay-reason"
                    className="tbox-textarea tbox-textarea-reason"
                    rows={3}
                    value={values.reason}
                    maxLength={PAYMENT_FIELDS.reason.maxLength}
                    onChange={(event) => setField('reason', event.target.value)}
                    placeholder={text.placeholderReason}
                    spellCheck={false}
                  />
                </div>
              </div>

              {/* 签字栏 */}
              <div className="tbox-group">
                <div className="tbox-group-head">
                  <h3 className="tbox-group-title">{text.groupSign}</h3>
                  <span className="tbox-group-hint">{text.groupSignHint}</span>
                </div>
                <div className="tbox-form-grid tbox-form-grid-3">
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-sign-cashier">
                      <span>{text.fieldCashier}</span>
                    </label>
                    <input
                      id="tbox-pay-sign-cashier"
                      type="text"
                      className="tbox-input"
                      value={values.signCashier}
                      maxLength={PAYMENT_FIELDS.signCashier.maxLength}
                      onChange={(event) => setField('signCashier', event.target.value)}
                      placeholder={text.placeholderSignature}
                      autoComplete="off"
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-sign-general">
                      <span>{text.fieldGeneralManager}</span>
                    </label>
                    <input
                      id="tbox-pay-sign-general"
                      type="text"
                      className="tbox-input"
                      value={values.signGeneralManager}
                      maxLength={PAYMENT_FIELDS.signGeneralManager.maxLength}
                      onChange={(event) => setField('signGeneralManager', event.target.value)}
                      placeholder={text.placeholderSignature}
                      autoComplete="off"
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-sign-finance">
                      <span>{text.fieldFinanceManager}</span>
                    </label>
                    <input
                      id="tbox-pay-sign-finance"
                      type="text"
                      className="tbox-input"
                      value={values.signFinanceManager}
                      maxLength={PAYMENT_FIELDS.signFinanceManager.maxLength}
                      onChange={(event) => setField('signFinanceManager', event.target.value)}
                      placeholder={text.placeholderSignature}
                      autoComplete="off"
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-sign-dept">
                      <span>{text.fieldDepartmentHead}</span>
                    </label>
                    <input
                      id="tbox-pay-sign-dept"
                      type="text"
                      className="tbox-input"
                      value={values.signDepartmentHead}
                      maxLength={PAYMENT_FIELDS.signDepartmentHead.maxLength}
                      onChange={(event) => setField('signDepartmentHead', event.target.value)}
                      placeholder={text.placeholderSignature}
                      autoComplete="off"
                    />
                  </div>
                  <div className="tbox-field">
                    <label className="tbox-label" htmlFor="tbox-pay-sign-handler">
                      <span>{text.fieldHandler}</span>
                    </label>
                    <input
                      id="tbox-pay-sign-handler"
                      type="text"
                      className="tbox-input"
                      value={values.signHandler}
                      maxLength={PAYMENT_FIELDS.signHandler.maxLength}
                      onChange={(event) => setField('signHandler', event.target.value)}
                      placeholder={text.placeholderHandler}
                      autoComplete="off"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          <aside className="tbox-card tbox-preview-card" aria-labelledby="tbox-pay-preview-title">
            <div className="tbox-preview-head">
              <h2 className="tbox-preview-title" id="tbox-pay-preview-title">
                <span className="tbox-preview-title-icon"><EyeIcon size={15} /></span>
                <span>{text.previewTitle}</span>
              </h2>
              <span className="tbox-preview-meta">{text.previewMeta}</span>
            </div>
            <div className="tbox-preview-stage">
              <div className="tbox-preview-wrap" ref={previewWrapRef}>
                <iframe
                  className="tbox-preview-frame"
                  title={text.previewFrameTitle}
                  aria-hidden="true"
                  tabIndex={-1}
                  srcDoc={previewHtml}
                  sandbox=""
                  scrolling="no"
                  style={{
                    width: `${PAYMENT_PAGE_WIDTH_PX}px`,
                    height: `${PAYMENT_PAGE_HEIGHT_PX}px`,
                    transform: `scale(${previewScale})`,
                  }}
                />
              </div>
            </div>
            <p className="tbox-preview-note">{text.previewNote}</p>
          </aside>
        </div>

      </div>

      <a
        ref={downloadRef}
        className="tbox-visually-hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {infoOpen && (
        <BaseInfoDialog
          text={text}
          baseInfo={baseInfo}
          persist={persistBaseInfo}
          onClose={closeInfoDialog}
        />
      )}
    </div>
  );
}