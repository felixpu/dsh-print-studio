import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import BaseInfoDialog from './BaseInfoDialog.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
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
import {
  addPaymentPresetValue,
  getPaymentPresetOptions,
  loadPaymentPresetState,
  persistPaymentPresetState,
} from './paymentPresetStore.js';
import {
  amountToChineseUppercase,
  formatAmountDisplay,
  formatAmountWithUppercase,
  sanitizeAmountInput,
} from './amountFormat.js';

const PAY_TEXT = {
  zh: {
    title: '付款申请单',
    subtitle: '按 Excel 模板还原；填写时可实时核对 A4 打印稿。',
    baseInfo: '基础资料',
    baseInfoTitle: '维护常用付款/收款单位与默认填写项',
    reset: '重置本单',
    resetTitle: '重置当前申请单：保留默认设置，清空付款理由、金额与已填签字',
    more: '更多',
    moreActions: '更多操作',
    formContext: '申请单 {index} / {total} · 第 {page} / {pages} 页',
    resetConfirmTitle: '重置当前申请单？',
    resetConfirmMsg: '将清空当前份的金额、付款理由与已填签字，并按默认资料重新回填；其他申请单不受影响。',
    resetConfirmLabel: '重置本单',
    deleteConfirmTitle: '删除当前申请单？',
    deleteConfirmMsg: '将删除第 {index} / {total} 份申请单，其内容不可恢复；其他申请单不受影响。',
    deleteConfirmLabel: '删除申请单',
    print: '打印申请单',
    printTitle: '生成打印稿并在新标签页打开，在打印稿中点击「打印 / 另存为 PDF」',
    storageWarning: '基础资料无法读取或保存，当前仅本次会话使用。',
    printOpened: '已在新标签页打开打印稿，请在新标签页点击「打印 / 另存为 PDF」。',
    printBlocked: '新标签页被拦截，已下载打印稿：{fileName}。打开下载的文件后点击「打印 / 另存为 PDF」。',
    printFailed: '无法打开打印稿：{reason}',
    unknownError: '未知错误',

    emptyInfoHint: '还没有常用资料；填写后可点「保存为常用…」，下次自动带出。',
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
    fieldPayeeSelect: '从常用收款单位填入',
    fieldPayerSelect: '从常用付款单位填入',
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
    noteAmount: '仅限数字 · 自动千分位 · 最多两位小数',
    selectPayeePlaceholder: '选择已保存的收款单位…',
    selectPayerPlaceholder: '选择已保存的付款单位…',
    placeholderDepartment: '选择或输入部门',
    placeholderAmount: '如：12,345.67',
    placeholderPayeeName: '收款单位全称',
    placeholderPayeeBank: '选择或输入开户银行',
    placeholderPayeeBankAccount: '银行账号',
    placeholderPayerName: '付款单位全称',
    placeholderPayerTaxNo: '纳税人识别号',
    placeholderPayerAddressPhone: '地址与联系电话',
    placeholderReason: '填写付款事由、合同/发票信息等',
    placeholderSignature: '可留空',
    placeholderHandler: '经办人姓名',
    presetInputTitle: '可从下拉选择预置项，也可直接输入',
    reasonPresetLabel: '常用付款理由',
    reasonPresetPlaceholder: '选择常用理由（可自行输入）',
    amountUppercaseLabel: '中文大写：',
    amountUppercaseEmpty: '输入金额后自动生成',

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
    formChip: '申请单 {index}',
    formChipAria: '切换到申请单 {index}，共 {total} 份（第 {page} 页）',
    formsAria: '申请单切换',
    formsSummary: '共 {count} 份申请单 · 每页 {perPage} 份 · 自动分页 {pages} 页',
    perPageLabel: '每页份数',
    perPageOption: '{n} 份',
    addForm: '新增申请单',
    addFormTitle: '在末尾新增一份空白申请单（按默认资料回填）',
    duplicateForm: '复制当前',
    duplicateFormTitle: '复制当前申请单并插入到其后',
    deleteForm: '删除当前',
    deleteFormTitle: '删除当前申请单（第 {index} 份，共 {total} 份）',
    deleteFormAria: '删除当前申请单（第 {index} 份，共 {total} 份）',
    deleteFormDisabledTitle: '至少保留一份申请单',
    printAll: '打印全部（{pages} 页）',
    printAllTitle: '生成共 {pages} 页打印稿（每页 {perPage} 份）并在新标签页打开，在打印稿中点击「打印 / 另存为 PDF」',
    windowTitleMulti: '付款申请单（共 {pages} 页）',
    printOpenedMulti: '已在新标签页打开打印稿，共 {pages} 页（每页 {perPage} 份）。请在新标签页点击「打印 / 另存为 PDF」，并确保全部页面输出。',
    printBlockedMulti: '新标签页被拦截，已下载 {pages} 页打印稿（每页 {perPage} 份）：{fileName}。打开下载的文件后点击「打印 / 另存为 PDF」，并确保全部页面输出。',
    previewMetaMulti: 'A4 · 纵向 · 共 {pages} 页',
    previewNoteMulti: '预览显示当前份所在的整页（可能包含同页其它份）；打印稿共 {pages} 页，每页 {perPage} 份，末页按实际份数排版。',
    previewPagerAria: '预览翻页',
    previewPrevPage: '上一页',
    previewNextPage: '下一页',
    previewPageIndicator: '第 {current} / {total} 页',
    mobileViewAria: '切换填写与预览',
    mobileTabForm: '填写',
    mobileTabPreview: '预览',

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
    infoSearchPlaceholder: '搜索单位、税号或账号',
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
    subtitle: 'Restored from the Excel template; check the A4 printout as you fill it in.',
    baseInfo: 'Base info',
    baseInfoTitle: 'Manage saved payers/payees and default fields',
    reset: 'Reset form',
    resetTitle: 'Reset the current request: keep defaults and clear reason, amount and signatures',
    more: 'More',
    moreActions: 'More actions',
    formContext: 'Request {index} of {total} · Page {page} of {pages}',
    resetConfirmTitle: 'Reset this request?',
    resetConfirmMsg: 'Amount, reason and signatures in this request will be cleared and refilled from your defaults. Other requests are not affected.',
    resetConfirmLabel: 'Reset request',
    deleteConfirmTitle: 'Delete this request?',
    deleteConfirmMsg: 'Request {index} of {total} will be deleted permanently. Other requests are not affected.',
    deleteConfirmLabel: 'Delete request',
    print: 'Print request',
    printTitle: 'Generate the print sheet in a new tab; click “Print / Save as PDF” there',
    storageWarning: 'Base info cannot be read or saved; it will only work for this session.',
    printOpened: 'The print sheet opened in a new tab. Click “Print / Save as PDF” there.',
    printBlocked: 'The new tab was blocked, so the print sheet was downloaded: {fileName}. Open it and click “Print / Save as PDF”.',
    printFailed: 'Could not open the print sheet: {reason}',
    unknownError: 'Unknown error',

    emptyInfoHint: 'No saved details yet. Fill in the fields and click “Save as common…” to reuse them next time.',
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
    fieldPayeeSelect: 'Fill from saved payee',
    fieldPayerSelect: 'Fill from saved payer',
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
    noteAmount: 'Digits only · thousands separators · up to 2 decimals',
    selectPayeePlaceholder: 'Choose a saved payee…',
    selectPayerPlaceholder: 'Choose a saved payer…',
    placeholderDepartment: 'Choose or enter a department',
    placeholderAmount: 'e.g. 12,345.67',
    placeholderPayeeName: 'Full payee name',
    placeholderPayeeBank: 'Choose or enter a bank',
    placeholderPayeeBankAccount: 'Bank account number',
    placeholderPayerName: 'Full payer name',
    placeholderPayerTaxNo: 'Tax identification number',
    placeholderPayerAddressPhone: 'Address and phone',
    placeholderReason: 'Purpose, contract or invoice details',
    placeholderSignature: 'Leave blank',
    placeholderHandler: 'Handler name',
    presetInputTitle: 'Choose a preset from the list or type your own',
    reasonPresetLabel: 'Common payment reasons',
    reasonPresetPlaceholder: 'Choose a common reason (or type below)',
    amountUppercaseLabel: 'Uppercase CNY amount: ',
    amountUppercaseEmpty: 'Generated automatically once you enter an amount',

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
    formChip: 'Request {index}',
    formChipAria: 'Switch to request {index} of {total} (page {page})',
    formsAria: 'Switch request',
    formsSummary: '{count} requests · {perPage} per page · automatically paginated into {pages} pages',
    perPageLabel: 'Requests per page',
    perPageOption: '{n}',
    addForm: 'Add request',
    addFormTitle: 'Add a blank request at the end (filled from defaults)',
    duplicateForm: 'Duplicate',
    duplicateFormTitle: 'Duplicate the current request and insert it after this one',
    deleteForm: 'Delete',
    deleteFormTitle: 'Delete the current request (request {index} of {total})',
    deleteFormAria: 'Delete the current request (request {index} of {total})',
    deleteFormDisabledTitle: 'At least one request must remain',
    printAll: 'Print all ({pages} pages)',
    printAllTitle: 'Generate a {pages}-page print sheet ({perPage} per page) in a new tab; click “Print / Save as PDF” there',
    windowTitleMulti: 'Payment request ({pages} pages)',
    printOpenedMulti: 'The print sheet opened in a new tab: {pages} pages ({perPage} per page). Click “Print / Save as PDF” there and make sure all pages are printed.',
    printBlockedMulti: 'The new tab was blocked, so the {pages}-page print sheet ({perPage} per page) was downloaded: {fileName}. Open it, click “Print / Save as PDF”, and make sure all pages are printed.',
    previewMetaMulti: 'A4 · Portrait · {pages} pages',
    previewNoteMulti: 'Preview shows the whole page containing the current request (which may include other requests on the same page); the printout has {pages} pages, {perPage} per page, with the last page using its actual count.',
    previewPagerAria: 'Preview page navigation',
    previewPrevPage: 'Previous page',
    previewNextPage: 'Next page',
    previewPageIndicator: 'Page {current} / {total}',
    mobileViewAria: 'Switch between form and preview',
    mobileTabForm: 'Form',
    mobileTabPreview: 'Preview',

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
    infoSearchPlaceholder: 'Search units or tax ID',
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

/** 预览/打印前把金额映射为规范数字+括号中文大写（括号内无「人民币」），不修改原始 values。 */
function toDisplayValues(rawValues) {
  const source = rawValues && typeof rawValues === 'object' ? rawValues : {};
  return { ...source, amount: formatAmountWithUppercase(source.amount) };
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

function PlusIcon(props) {
  const size = props && props.size ? props.size : 14;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  );
}

function CopyIcon(props) {
  const size = props && props.size ? props.size : 14;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </svg>
  );
}

function TrashIcon(props) {
  const size = props && props.size ? props.size : 14;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4.5 7h15" />
      <path d="M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7" />
      <path d="m6.6 7 .8 11.6A1.5 1.5 0 0 0 8.9 20h6.2a1.5 1.5 0 0 0 1.5-1.4L17.4 7" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}

function ChevronLeftIcon(props) {
  const size = props && props.size ? props.size : 15;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m14.5 6-6 6 6 6" />
    </svg>
  );
}

function ChevronRightIcon(props) {
  const size = props && props.size ? props.size : 15;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m9.5 6 6 6-6 6" />
    </svg>
  );
}

function ChevronDownIcon(props) {
  const size = props && props.size ? props.size : 14;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m6 9.5 6 6 6-6" />
    </svg>
  );
}

let paymentFormSequence = 0;
function nextPaymentFormId() {
  paymentFormSequence += 1;
  return `tbox-pay-form-${Date.now().toString(36)}-${paymentFormSequence.toString(36)}`;
}

/** 新建一份申请单：日期今天；部门/经办人/收付款单位按基础资料默认设置回填；理由/金额/其他签字为空。 */
function createDefaultPaymentForm(info, forcedId) {
  const source = info && typeof info === 'object' ? info : {};
  const payers = Array.isArray(source.payers) ? source.payers : [];
  const payees = Array.isArray(source.payees) ? source.payees : [];
  const defaults = source.defaults && typeof source.defaults === 'object' ? source.defaults : {};
  const payer = payers.find((item) => item && item.id === defaults.payerId);
  const payee = payees.find((item) => item && item.id === defaults.payeeId);
  const fresh = createEmptyPaymentValues(localTodayIso());
  return {
    id: forcedId || nextPaymentFormId(),
    values: {
      ...fresh,
      department: typeof defaults.department === 'string' ? defaults.department : '',
      signHandler: typeof defaults.handler === 'string' ? defaults.handler : '',
      payerName: payer ? payer.name || '' : '',
      payerTaxNo: payer ? payer.taxNo || '' : '',
      payerAddressPhone: payer ? payer.addressPhone || '' : '',
      payeeName: payee ? payee.name || '' : '',
      payeeBank: payee ? payee.bank || '' : '',
      payeeBankAccount: payee ? payee.bankAccount || '' : '',
    },
    selectedPayerId: payer ? payer.id : '',
    selectedPayeeId: payee ? payee.id : '',
  };
}

/**
 * 当前份是否已有需要确认的内容：金额、理由、收付款字段、签字栏任一非空。
 * 不计默认部门；默认经办人自动回填的 signHandler 与默认值相同也不视为用户内容。
 */
function formHasContent(values, defaultHandler = '') {
  const source = values && typeof values === 'object' ? values : {};
  const defaultHandlerText = typeof defaultHandler === 'string' ? defaultHandler.trim() : '';
  const fields = [
    'reason', 'amount', 'payeeName', 'payeeBank', 'payeeBankAccount',
    'payerName', 'payerTaxNo', 'payerAddressPhone',
    'signCashier', 'signGeneralManager', 'signFinanceManager', 'signDepartmentHead', 'signHandler',
  ];
  return fields.some((field) => {
    const raw = source[field];
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) return false;
    if (field === 'signHandler' && defaultHandlerText && text === defaultHandlerText) return false;
    return true;
  });
}

export default function PaymentRequestTool({ lang = 'zh', active = true }) {
  const langKey = lang === 'en' ? 'en' : 'zh';
  const text = PAY_TEXT[langKey];
  const [forms, setForms] = useState(() => [createDefaultPaymentForm(null)]);
  const [activeFormId, setActiveFormId] = useState(() => forms[0].id);
  const [baseInfo, setBaseInfo] = useState(() => createEmptyBaseInfo());
  // 字段预置候选（部门/开户银行/付款理由/签字栏）：工具级全局 state，不随份切换清空；按账号 scope 落盘。
  const [presetState, setPresetState] = useState(() => loadPaymentPresetState());
  const [baseInfoReady, setBaseInfoReady] = useState(false);
  const [storageIssue, setStorageIssue] = useState(null);
  const [payeeHint, setPayeeHint] = useState(null);
  const [payerHint, setPayerHint] = useState(null);
  const [printStatus, setPrintStatus] = useState(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [previewScale, setPreviewScale] = useState(0.5);
  // 每页份数 1/2/3：默认 2，仅会话 state，不写入基础资料；切换时即时重新分组/分页/预览。
  const [perPage, setPerPage] = useState(2);
  const [formMenuOpen, setFormMenuOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [mobileView, setMobileView] = useState('form');

  const pageRef = useRef(null);
  const previewWrapRef = useRef(null);
  const infoBtnRef = useRef(null);
  const formMenuRef = useRef(null);
  const moreBtnRef = useRef(null);
  const wasConfirmOpenRef = useRef(false);
  const downloadRef = useRef(null);
  const wasInfoOpenRef = useRef(false);
  const downloadUrlsRef = useRef([]);
  const presetStateRef = useRef(presetState);
  const payeeHintTimerRef = useRef(null);
  const payerHintTimerRef = useRef(null);

  // 当前份派生值：既有的表单/预览/保存逻辑都只作用于 active form，其他份数据不受影响。
  const formCount = forms.length;
  const activeFormIndex = Math.max(0, forms.findIndex((form) => form.id === activeFormId));
  const activeForm = forms[activeFormIndex] || forms[0];
  const activeFormKey = activeForm ? activeForm.id : '';
  const values = activeForm ? activeForm.values : createEmptyPaymentValues(localTodayIso());
  const selectedPayeeId = activeForm ? activeForm.selectedPayeeId || '' : '';
  const selectedPayerId = activeForm ? activeForm.selectedPayerId || '' : '';
  const pageCount = Math.max(1, Math.ceil(formCount / perPage));
  const activePageIndex = Math.min(pageCount - 1, Math.floor(activeFormIndex / perPage));
  const multiForm = formCount > 1;

  function updateActiveForm(updater) {
    setForms((prev) => prev.map((form) => (form.id === activeFormKey ? updater(form) : form)));
  }

  function setField(field, value) {
    updateActiveForm((form) => ({ ...form, values: { ...form.values, [field]: value } }));
  }

  function rememberPreset(field, rawValue) {
    const value = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!value) return;
    const prev = presetStateRef.current;
    const next = addPaymentPresetValue(prev, field, value);
    presetStateRef.current = next;
    setPresetState(next);
    // 非抛持久化 helper：存储失败不影响本次会话内存候选与输入。
    persistPaymentPresetState(next);
  }

  function handleReasonPresetChange(event) {
    const value = event.target.value;
    if (value) setField('reason', value);
  }

  function clearPayeeHint() {
    if (payeeHintTimerRef.current) {
      clearTimeout(payeeHintTimerRef.current);
      payeeHintTimerRef.current = null;
    }
    setPayeeHint(null);
  }

  function clearPayerHint() {
    if (payerHintTimerRef.current) {
      clearTimeout(payerHintTimerRef.current);
      payerHintTimerRef.current = null;
    }
    setPayerHint(null);
  }

  function showPayeeHint(hint) {
    clearPayeeHint();
    setPayeeHint(hint);
    if (hint && hint.type === 'success') {
      payeeHintTimerRef.current = setTimeout(() => {
        payeeHintTimerRef.current = null;
        setPayeeHint(null);
      }, 2500);
    }
  }

  function showPayerHint(hint) {
    clearPayerHint();
    setPayerHint(hint);
    if (hint && hint.type === 'success') {
      payerHintTimerRef.current = setTimeout(() => {
        payerHintTimerRef.current = null;
        setPayerHint(null);
      }, 2500);
    }
  }

  function applyInfoDefaults(info, fillOnlyEmpty = true) {
    const payer = info.payers.find((item) => item.id === info.defaults.payerId);
    const payee = info.payees.find((item) => item.id === info.defaults.payeeId);
    updateActiveForm((form) => ({
      ...form,
      selectedPayerId: payer ? payer.id : '',
      selectedPayeeId: payee ? payee.id : '',
      values: {
        ...form.values,
        department: !fillOnlyEmpty || !form.values.department ? (info.defaults.department || '') : form.values.department,
        signHandler: !fillOnlyEmpty || !form.values.signHandler ? (info.defaults.handler || '') : form.values.signHandler,
        payerName: !fillOnlyEmpty || !form.values.payerName ? (payer ? payer.name : '') : form.values.payerName,
        payerTaxNo: !fillOnlyEmpty || !form.values.payerTaxNo ? (payer ? payer.taxNo : '') : form.values.payerTaxNo,
        payerAddressPhone: !fillOnlyEmpty || !form.values.payerAddressPhone ? (payer ? payer.addressPhone : '') : form.values.payerAddressPhone,
        payeeName: !fillOnlyEmpty || !form.values.payeeName ? (payee ? payee.name : '') : form.values.payeeName,
        payeeBank: !fillOnlyEmpty || !form.values.payeeBank ? (payee ? payee.bank : '') : form.values.payeeBank,
        payeeBankAccount: !fillOnlyEmpty || !form.values.payeeBankAccount ? (payee ? payee.bankAccount : '') : form.values.payeeBankAccount,
      },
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
      if (payeeHintTimerRef.current) clearTimeout(payeeHintTimerRef.current);
      if (payerHintTimerRef.current) clearTimeout(payerHintTimerRef.current);
    };
    // 仅挂载时加载一次基础资料；tool 切换使用 hidden 保留会话内状态。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 选中的常用单位被删除后，清掉所有份中悬空的选择态（已填写字段保持不动）。
  useEffect(() => {
    setForms((prev) => {
      let changed = false;
      const next = prev.map((form) => {
        if (!form.selectedPayerId || baseInfo.payers.some((item) => item.id === form.selectedPayerId)) return form;
        changed = true;
        return { ...form, selectedPayerId: '' };
      });
      return changed ? next : prev;
    });
  }, [baseInfo.payers]);
  useEffect(() => {
    setForms((prev) => {
      let changed = false;
      const next = prev.map((form) => {
        if (!form.selectedPayeeId || baseInfo.payees.some((item) => item.id === form.selectedPayeeId)) return form;
        changed = true;
        return { ...form, selectedPayeeId: '' };
      });
      return changed ? next : prev;
    });
  }, [baseInfo.payees]);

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

  // 「更多」菜单：点击外部 / Escape 关闭；Escape 时回焦触发按钮。
  useEffect(() => {
    if (!formMenuOpen) return undefined;
    const handleDocumentMouseDown = (event) => {
      if (formMenuRef.current && !formMenuRef.current.contains(event.target)) {
        setFormMenuOpen(false);
      }
    };
    const handleDocumentKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setFormMenuOpen(false);
      const trigger = moreBtnRef.current;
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
    };
    document.addEventListener('mousedown', handleDocumentMouseDown);
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleDocumentMouseDown);
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [formMenuOpen]);

  // 确认框关闭后（取消 / Escape / 遮罩 / 确认执行）把焦点还给「更多」按钮。
  // 延后到确认框卸载后的下一帧再聚焦，避免浏览器/遮罩点击的默认动作把焦点丢回 body。
  useEffect(() => {
    if (confirmDialog) {
      wasConfirmOpenRef.current = true;
      return undefined;
    }
    if (!wasConfirmOpenRef.current) return undefined;
    wasConfirmOpenRef.current = false;
    const restoreFocus = () => {
      const trigger = moreBtnRef.current;
      if (!trigger || typeof trigger.focus !== 'function') return;
      if (typeof trigger.getClientRects === 'function' && trigger.getClientRects().length === 0) return;
      try {
        trigger.focus({ preventScroll: true });
      } catch {
        try {
          trigger.focus();
        } catch {
          /* ignore */
        }
      }
    };
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      const timer = setTimeout(restoreFocus, 0);
      return () => clearTimeout(timer);
    }
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      restoreFocus();
      secondFrame = window.requestAnimationFrame(restoreFocus);
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [confirmDialog]);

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
  }, [active, mobileView]);

  const previewHtml = useMemo(() => {
    // 单份保持原单份预览；多份时显示当前份所在的整页（可能包含同页其它份），与打印共用页级版式。
    // 预览前统一把金额映射为规范格式（千分位 + 固定 2 位小数），不修改表单状态。
    if (forms.length <= 1) {
      return buildPaymentPreviewHtml(toDisplayValues(forms[0] ? forms[0].values : values), { lang: langKey });
    }
    const start = activePageIndex * perPage;
    const pageSlice = forms.slice(start, start + perPage).map((form) => toDisplayValues(form.values));
    return buildPaymentPreviewHtml(pageSlice, { lang: langKey, perPage });
  }, [forms, activePageIndex, perPage, langKey, values]);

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
    clearPayeeHint();
    const record = baseInfo.payees.find((item) => item.id === id);
    updateActiveForm((form) => ({
      ...form,
      selectedPayeeId: id,
      values: record
        ? {
          ...form.values,
          payeeName: record.name || '',
          payeeBank: record.bank || '',
          payeeBankAccount: record.bankAccount || '',
        }
        : form.values,
    }));
  }

  function handleSelectPayer(event) {
    const id = event.target.value;
    clearPayerHint();
    const record = baseInfo.payers.find((item) => item.id === id);
    updateActiveForm((form) => ({
      ...form,
      selectedPayerId: id,
      values: record
        ? {
          ...form.values,
          payerName: record.name || '',
          payerTaxNo: record.taxNo || '',
          payerAddressPhone: record.addressPhone || '',
        }
        : form.values,
    }));
  }

  function handleSavePayeeCommon() {
    const name = values.payeeName.trim();
    if (!name) {
      showPayeeHint({ type: 'error', text: text.payeeNameRequired });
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
      showPayeeHint({ type: 'error', text: formatText(text.saveFailed, { reason: errorText(error, text.infoSaveFailedFallback) }) });
      return;
    }
    const result = persistBaseInfo(next);
    if (!result.ok) {
      showPayeeHint({ type: 'error', text: formatText(text.saveFailed, { reason: result.error || text.infoSaveFailedFallback }) });
      return;
    }
    updateActiveForm((form) => ({ ...form, selectedPayeeId: targetId }));
    showPayeeHint({ type: 'success', text: text.savedPayee });
  }

  function handleSavePayerCommon() {
    const name = values.payerName.trim();
    if (!name) {
      showPayerHint({ type: 'error', text: text.payerNameRequired });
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
      showPayerHint({ type: 'error', text: formatText(text.saveFailed, { reason: errorText(error, text.infoSaveFailedFallback) }) });
      return;
    }
    const result = persistBaseInfo(next);
    if (!result.ok) {
      showPayerHint({ type: 'error', text: formatText(text.saveFailed, { reason: result.error || text.infoSaveFailedFallback }) });
      return;
    }
    updateActiveForm((form) => ({ ...form, selectedPayerId: targetId }));
    showPayerHint({ type: 'success', text: text.savedPayer });
  }

  function performReset() {
    // 仅重置当前份：清空理由/金额/其他签字、日期今天，按当前默认回填收付款/部门/经办人；其他份保留。
    const fresh = createDefaultPaymentForm(baseInfo, activeFormKey);
    setForms((prev) => prev.map((form) => (form.id === activeFormKey ? fresh : form)));
    clearFormHints();
    setConfirmDialog(null);
    setFormMenuOpen(false);
  }

  function requestReset() {
    setFormMenuOpen(false);
    if (formHasContent(values, baseInfo.defaults.handler)) {
      setConfirmDialog({ type: 'reset' });
      return;
    }
    performReset();
  }

  function clearFormHints() {
    clearPayeeHint();
    clearPayerHint();
    setPrintStatus(null);
  }

  function selectForm(id) {
    if (!forms.some((form) => form.id === id)) return;
    setFormMenuOpen(false);
    setConfirmDialog(null);
    setActiveFormId(id);
    clearFormHints();
  }

  function handleAddForm() {
    // 在末尾新增空白新单；默认基础资料按当前 baseInfo.defaults 回填；自动设为当前。
    const fresh = createDefaultPaymentForm(baseInfo);
    setFormMenuOpen(false);
    setConfirmDialog(null);
    setForms((prev) => [...prev, fresh]);
    setActiveFormId(fresh.id);
    clearFormHints();
  }

  function handleDuplicateForm() {
    // 深拷贝当前份 values 与选择状态，插入到当前份之后；自动设为当前。
    if (!activeForm) return;
    setFormMenuOpen(false);
    setConfirmDialog(null);
    const copy = {
      id: nextPaymentFormId(),
      values: { ...activeForm.values },
      selectedPayerId: activeForm.selectedPayerId || '',
      selectedPayeeId: activeForm.selectedPayeeId || '',
    };
    setForms((prev) => {
      const index = prev.findIndex((form) => form.id === activeFormKey);
      if (index < 0) return [...prev, copy];
      const next = prev.slice();
      next.splice(index + 1, 0, copy);
      return next;
    });
    setActiveFormId(copy.id);
    clearFormHints();
  }

  function performDelete() {
    if (forms.length <= 1) {
      setConfirmDialog(null);
      return;
    }
    const index = forms.findIndex((form) => form.id === activeFormKey);
    const next = forms.filter((form) => form.id !== activeFormKey);
    const neighbor = next[Math.min(Math.max(index, 0), next.length - 1)] || next[0];
    setForms(next);
    setActiveFormId(neighbor.id);
    setConfirmDialog(null);
    setFormMenuOpen(false);
    clearFormHints();
  }

  function requestDelete() {
    if (!multiForm) return;
    setFormMenuOpen(false);
    setConfirmDialog({ type: 'delete' });
  }

  function goRelativePage(delta) {
    // 按整页切换：目标页第一份设为 active（编辑区随之切换，预览显示目标整页）。
    const targetPageIndex = activePageIndex + delta;
    if (targetPageIndex < 0 || targetPageIndex >= pageCount) return;
    const targetForm = forms[targetPageIndex * perPage];
    if (targetForm) selectForm(targetForm.id);
  }

  function handlePerPageChange(next) {
    const value = Number(next);
    if (value !== 1 && value !== 2 && value !== 3) return;
    setFormMenuOpen(false);
    setConfirmDialog(null);
    setPerPage(value);
    clearFormHints();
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
    const allValues = forms.map((form) => toDisplayValues(form.values));
    const totalForms = allValues.length;
    const batch = totalForms > 1;
    const totalPages = Math.max(1, Math.ceil(totalForms / perPage));
    // 单份走旧单值路径（保持原打印行为）；多份按 perPage 分组分页（每页按实际份数 k 版式）。
    // 打印前金额已映射为规范数字+括号中文大写（toDisplayValues），模板仍只做纯文本转义。
    const html = batch
      ? buildPaymentPrintHtml(allValues, { lang: langKey, perPage })
      : buildPaymentPrintHtml(toDisplayValues(values), { lang: langKey });
    const fileName = batch
      ? paymentPrintFileName(allValues, { perPage })
      : paymentPrintFileName(values);

    let opened = false;
    if (printTab && !printTab.closed) {
      try {
        printTab.document.open();
        printTab.document.write(html);
        printTab.document.close();
        try {
          printTab.document.title = batch ? formatText(text.windowTitleMulti, { pages: totalPages }) : text.title;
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
      setPrintStatus({
        type: 'success',
        text: batch
          ? formatText(text.printOpenedMulti, { pages: totalPages, perPage })
          : text.printOpened,
      });
    } else {
      try {
        triggerHtmlDownload(html, fileName);
        setPrintStatus({
          type: 'warn',
          text: batch
            ? formatText(text.printBlockedMulti, { pages: totalPages, perPage, fileName })
            : formatText(text.printBlocked, { fileName }),
        });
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
  const printButtonText = multiForm ? formatText(text.printAll, { pages: pageCount }) : text.print;
  const printButtonTitle = multiForm
    ? formatText(text.printAllTitle, { pages: pageCount, perPage })
    : text.printTitle;
  const formContext = formatText(text.formContext, {
    index: activeFormIndex + 1,
    total: formCount,
    page: activePageIndex + 1,
    pages: pageCount,
  });
  const previewMeta = multiForm
    ? formatText(text.previewMetaMulti, { pages: pageCount })
    : text.previewMeta;
  const previewNote = multiForm
    ? formatText(text.previewNoteMulti, { pages: pageCount, perPage })
    : text.previewNote;
  const departmentOptions = getPaymentPresetOptions('department', presetState, [baseInfoReady ? baseInfo.defaults.department : '']);
  const payeeBankOptions = getPaymentPresetOptions('payeeBank', presetState);
  const reasonOptions = getPaymentPresetOptions('reason', presetState);
  const signCashierOptions = getPaymentPresetOptions('signCashier', presetState);
  const signGeneralManagerOptions = getPaymentPresetOptions('signGeneralManager', presetState);
  const signFinanceManagerOptions = getPaymentPresetOptions('signFinanceManager', presetState);
  const signDepartmentHeadOptions = getPaymentPresetOptions('signDepartmentHead', presetState);
  const signHandlerOptions = getPaymentPresetOptions('signHandler', presetState, [baseInfoReady ? baseInfo.defaults.handler : '']);
  const amountUppercaseText = values.amount && values.amount.trim()
    ? amountToChineseUppercase(values.amount)
    : text.amountUppercaseEmpty;

  return (
    <div className={`tbox-payment${mobileView === 'form' ? ' is-mobile-form' : ' is-mobile-preview'}`}>
      <div className="tbox-payment-page" ref={pageRef}>
        <header className="tbox-pay-header">
          <div className="tbox-pay-heading">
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
              className="bps-btn bps-btn-primary"
              onClick={handlePrint}
              title={printButtonTitle}
            >
              <PrinterIcon size={16} />
              <span>{printButtonText}</span>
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

        {multiForm && (
          <div className="tbox-forms-panel" aria-label={text.formsAria}>
            <div className="tbox-forms-bar">
              <div className="tbox-forms-tabs" role="group" aria-label={text.formsAria}>
                {forms.map((form, index) => {
                  const isActive = form.id === activeFormKey;
                  const chipLabel = formatText(text.formChip, { index: index + 1 });
                  const formPageIndex = Math.floor(index / perPage) + 1;
                  const chipAria = formatText(text.formChipAria, {
                    index: index + 1,
                    total: formCount,
                    page: formPageIndex,
                  });
                  return (
                    <button
                      key={form.id}
                      type="button"
                      className={`tbox-form-chip${isActive ? ' is-active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => selectForm(form.id)}
                      title={chipAria}
                      aria-label={chipAria}
                    >
                      {chipLabel}
                    </button>
                  );
                })}
              </div>
              <div className="tbox-forms-actions">
                <button
                  type="button"
                  className="bps-btn bps-btn-ghost bps-btn-sm"
                  onClick={handleAddForm}
                  title={text.addFormTitle}
                >
                  <PlusIcon size={14} />
                  <span>{text.addForm}</span>
                </button>
                <button
                  type="button"
                  className="bps-btn bps-btn-ghost bps-btn-sm"
                  onClick={handleDuplicateForm}
                  title={text.duplicateFormTitle}
                >
                  <CopyIcon size={14} />
                  <span>{text.duplicateForm}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <div className={`tbox-pay-grid ${mobileView === 'form' ? 'is-mobile-form' : 'is-mobile-preview'}`}>
          <section className="tbox-card tbox-form-card" aria-labelledby="tbox-form-title">
            <div className="tbox-form-head">
              <div className="tbox-form-head-main">
                <h2 className="tbox-form-title" id="tbox-form-title">{text.formTitle}</h2>
                <span className="tbox-form-context">{formContext}</span>
              </div>
              <div className="tbox-form-head-actions">
                {!multiForm && (
                  <button
                    type="button"
                    className="bps-btn bps-btn-ghost bps-btn-sm"
                    onClick={handleAddForm}
                    title={text.addFormTitle}
                  >
                    <PlusIcon size={14} />
                    <span>{text.addForm}</span>
                  </button>
                )}
                <div className="tbox-form-more-wrap" ref={formMenuRef}>
                  <button
                    ref={moreBtnRef}
                    type="button"
                    className="bps-btn bps-btn-ghost bps-btn-sm"
                    aria-haspopup="menu"
                    aria-expanded={formMenuOpen}
                    aria-controls="tbox-form-more-menu"
                    aria-label={text.moreActions}
                    title={text.moreActions}
                    onClick={() => setFormMenuOpen((prev) => !prev)}
                  >
                    <span>{text.more}</span>
                    <ChevronDownIcon size={14} />
                  </button>
                  {formMenuOpen && (
                    <div
                      className="tbox-form-more-menu"
                      id="tbox-form-more-menu"
                      role="menu"
                      aria-label={text.moreActions}
                      onKeyDown={(event) => {
                        if (event.key === 'Tab') setFormMenuOpen(false);
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        className="tbox-menu-item"
                        onClick={requestReset}
                        title={text.resetTitle}
                      >
                        <ResetIcon size={14} />
                        <span>{text.reset}</span>
                      </button>
                      {multiForm && (
                        <button
                          type="button"
                          role="menuitem"
                          className="tbox-menu-item tbox-menu-item-danger"
                          onClick={requestDelete}
                          title={formatText(text.deleteFormTitle, { index: activeFormIndex + 1, total: formCount })}
                        >
                          <TrashIcon size={14} />
                          <span>{text.deleteForm}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="tbox-form-body">
              {infoEmpty && (
                <p className="tbox-form-tip">
                  <InfoIcon size={15} />
                  <span>{text.emptyInfoHint}</span>
                </p>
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
                      onBlur={(event) => rememberPreset('department', event.target.value)}
                      list="tbox-pay-department-presets"
                      title={text.presetInputTitle}
                      placeholder={text.placeholderDepartment}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <datalist id="tbox-pay-department-presets">
                      {departmentOptions.map((option) => <option key={option} value={option} />)}
                    </datalist>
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
                      className="tbox-input tbox-input-nums"
                      value={values.amount}
                      maxLength={PAYMENT_FIELDS.amount.maxLength}
                      inputMode="decimal"
                      onChange={(event) => setField('amount', sanitizeAmountInput(event.target.value))}
                      onBlur={(event) => setField('amount', formatAmountDisplay(event.target.value))}
                      placeholder={text.placeholderAmount}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <span className="tbox-amount-uppercase" aria-live="polite">
                      {text.amountUppercaseLabel}
                      {amountUppercaseText}
                    </span>
                  </div>
                </div>
              </div>

              {/* 收款信息 */}
              <div className="tbox-group" aria-labelledby="tbox-payee-group-title">
                <div className="tbox-group-head">
                  <h3 className="tbox-group-title" id="tbox-payee-group-title">{text.groupPayee}</h3>
                </div>
                <div className="tbox-form-grid">
                  {baseInfo.payees.length > 0 && (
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
                  )}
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
                      onChange={(event) => {
                        setField('payeeName', event.target.value);
                        clearPayeeHint();
                      }}
                      placeholder={text.placeholderPayeeName}
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={payeeHint?.type === 'error' || undefined}
                      aria-describedby={payeeHint ? 'tbox-pay-payee-status' : undefined}
                    />
                    <div className="tbox-field-foot">
                      <button
                        type="button"
                        className="bps-btn bps-btn-ghost bps-btn-sm"
                        onClick={handleSavePayeeCommon}
                      >
                        <SaveIcon size={13} />
                        <span>{text.savePayee}</span>
                      </button>
                      {payeeHint && (
                        <span
                          id="tbox-pay-payee-status"
                          className={`tbox-save-status${payeeHint.type === 'error' ? ' is-error' : ''}`}
                          role={payeeHint.type === 'error' ? 'alert' : 'status'}
                          aria-live={payeeHint.type === 'error' ? 'assertive' : 'polite'}
                        >
                          {payeeHint.text}
                        </span>
                      )}
                    </div>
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
                      onChange={(event) => {
                        setField('payeeBank', event.target.value);
                        clearPayeeHint();
                      }}
                      onBlur={(event) => rememberPreset('payeeBank', event.target.value)}
                      list="tbox-pay-payee-bank-presets"
                      title={text.presetInputTitle}
                      placeholder={text.placeholderPayeeBank}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <datalist id="tbox-pay-payee-bank-presets">
                      {payeeBankOptions.map((option) => <option key={option} value={option} />)}
                    </datalist>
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
                      onChange={(event) => {
                        setField('payeeBankAccount', event.target.value);
                        clearPayeeHint();
                      }}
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
                  <h3 className="tbox-group-title" id="tbox-payer-group-title">{text.groupPayer}</h3>
                </div>
                <div className="tbox-form-grid">
                  {baseInfo.payers.length > 0 && (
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
                  )}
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
                      onChange={(event) => {
                        setField('payerName', event.target.value);
                        clearPayerHint();
                      }}
                      placeholder={text.placeholderPayerName}
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={payerHint?.type === 'error' || undefined}
                      aria-describedby={payerHint ? 'tbox-pay-payer-status' : undefined}
                    />
                    <div className="tbox-field-foot">
                      <button
                        type="button"
                        className="bps-btn bps-btn-ghost bps-btn-sm"
                        onClick={handleSavePayerCommon}
                      >
                        <SaveIcon size={13} />
                        <span>{text.savePayer}</span>
                      </button>
                      {payerHint && (
                        <span
                          id="tbox-pay-payer-status"
                          className={`tbox-save-status${payerHint.type === 'error' ? ' is-error' : ''}`}
                          role={payerHint.type === 'error' ? 'alert' : 'status'}
                          aria-live={payerHint.type === 'error' ? 'assertive' : 'polite'}
                        >
                          {payerHint.text}
                        </span>
                      )}
                    </div>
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
                      onChange={(event) => {
                        setField('payerTaxNo', event.target.value);
                        clearPayerHint();
                      }}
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
                      onChange={(event) => {
                        setField('payerAddressPhone', event.target.value);
                        clearPayerHint();
                      }}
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
                  <label className="tbox-visually-hidden" htmlFor="tbox-pay-reason">{text.fieldReason}</label>
                  <div className="tbox-reason-preset-row">
                    <select
                      id="tbox-pay-reason-preset"
                      className="tbox-select"
                      aria-label={text.reasonPresetLabel}
                      title={text.reasonPresetLabel}
                      value=""
                      onChange={handleReasonPresetChange}
                    >
                      <option value="">{text.reasonPresetPlaceholder}</option>
                      {reasonOptions.map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  </div>
                  <textarea
                    id="tbox-pay-reason"
                    className="tbox-textarea tbox-textarea-reason"
                    rows={3}
                    value={values.reason}
                    maxLength={PAYMENT_FIELDS.reason.maxLength}
                    onChange={(event) => setField('reason', event.target.value)}
                    onBlur={(event) => rememberPreset('reason', event.target.value)}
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
                      onBlur={(event) => rememberPreset('signCashier', event.target.value)}
                      list="tbox-pay-sign-cashier-presets"
                      title={text.presetInputTitle}
                      placeholder={text.placeholderSignature}
                      autoComplete="off"
                    />
                    <datalist id="tbox-pay-sign-cashier-presets">
                      {signCashierOptions.map((option) => <option key={option} value={option} />)}
                    </datalist>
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
                      onBlur={(event) => rememberPreset('signGeneralManager', event.target.value)}
                      list="tbox-pay-sign-general-presets"
                      title={text.presetInputTitle}
                      placeholder={text.placeholderSignature}
                      autoComplete="off"
                    />
                    <datalist id="tbox-pay-sign-general-presets">
                      {signGeneralManagerOptions.map((option) => <option key={option} value={option} />)}
                    </datalist>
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
                      onBlur={(event) => rememberPreset('signFinanceManager', event.target.value)}
                      list="tbox-pay-sign-finance-presets"
                      title={text.presetInputTitle}
                      placeholder={text.placeholderSignature}
                      autoComplete="off"
                    />
                    <datalist id="tbox-pay-sign-finance-presets">
                      {signFinanceManagerOptions.map((option) => <option key={option} value={option} />)}
                    </datalist>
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
                      onBlur={(event) => rememberPreset('signDepartmentHead', event.target.value)}
                      list="tbox-pay-sign-dept-presets"
                      title={text.presetInputTitle}
                      placeholder={text.placeholderSignature}
                      autoComplete="off"
                    />
                    <datalist id="tbox-pay-sign-dept-presets">
                      {signDepartmentHeadOptions.map((option) => <option key={option} value={option} />)}
                    </datalist>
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
                      onBlur={(event) => rememberPreset('signHandler', event.target.value)}
                      list="tbox-pay-sign-handler-presets"
                      title={text.presetInputTitle}
                      placeholder={text.placeholderHandler}
                      autoComplete="off"
                    />
                    <datalist id="tbox-pay-sign-handler-presets">
                      {signHandlerOptions.map((option) => <option key={option} value={option} />)}
                    </datalist>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <aside className="tbox-card tbox-preview-card" aria-labelledby="tbox-pay-preview-title">
            <div className="tbox-preview-head">
              <h2 className="tbox-preview-title" id="tbox-pay-preview-title">{text.previewTitle}</h2>
              <span className="tbox-preview-meta">{previewMeta}</span>
            </div>
            {multiForm && (
              <div className="tbox-preview-toolbar">
                <div className="tbox-per-page" role="group" aria-labelledby="tbox-per-page-label">
                  <span className="tbox-per-page-label" id="tbox-per-page-label">{text.perPageLabel}</span>
                  <div className="tbox-per-page-options">
                    {[1, 2, 3].map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={`tbox-per-page-btn${perPage === option ? ' is-active' : ''}`}
                        aria-pressed={perPage === option}
                        onClick={() => handlePerPageChange(option)}
                      >
                        {formatText(text.perPageOption, { n: option })}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="tbox-preview-pager" role="group" aria-label={text.previewPagerAria}>
                  <button
                    type="button"
                    className="tbox-pager-btn"
                    onClick={() => goRelativePage(-1)}
                    disabled={activePageIndex <= 0}
                    aria-label={text.previewPrevPage}
                    title={text.previewPrevPage}
                  >
                    <ChevronLeftIcon size={15} />
                  </button>
                  <span className="tbox-pager-indicator" aria-live="polite">
                    {formatText(text.previewPageIndicator, { current: activePageIndex + 1, total: pageCount })}
                  </span>
                  <button
                    type="button"
                    className="tbox-pager-btn"
                    onClick={() => goRelativePage(1)}
                    disabled={activePageIndex >= pageCount - 1}
                    aria-label={text.previewNextPage}
                    title={text.previewNextPage}
                  >
                    <ChevronRightIcon size={15} />
                  </button>
                </div>
              </div>
            )}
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
            <p className="tbox-preview-note">{previewNote}</p>
          </aside>
        </div>

        <div
          className="tbox-mobile-view-switch"
          role="group"
          aria-label={text.mobileViewAria}
        >
          <button
            type="button"
            className={`tbox-mobile-view-btn${mobileView === 'form' ? ' is-active' : ''}`}
            aria-pressed={mobileView === 'form'}
            onClick={() => setMobileView('form')}
          >
            {text.mobileTabForm}
          </button>
          <button
            type="button"
            className={`tbox-mobile-view-btn${mobileView === 'preview' ? ' is-active' : ''}`}
            aria-pressed={mobileView === 'preview'}
            onClick={() => setMobileView('preview')}
          >
            {text.mobileTabPreview}
          </button>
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
          presetState={presetState}
          rememberPreset={rememberPreset}
          onClose={closeInfoDialog}
        />
      )}

      {confirmDialog && (
        <ConfirmDialog
          title={confirmDialog.type === 'delete' ? text.deleteConfirmTitle : text.resetConfirmTitle}
          message={confirmDialog.type === 'delete'
            ? formatText(text.deleteConfirmMsg, { index: activeFormIndex + 1, total: formCount })
            : text.resetConfirmMsg}
          confirmLabel={confirmDialog.type === 'delete' ? text.deleteConfirmLabel : text.resetConfirmLabel}
          cancelLabel={text.infoCancel}
          onConfirm={confirmDialog.type === 'delete' ? performDelete : performReset}
          onCancel={() => setConfirmDialog(null)}
        />
      )}
    </div>
  );
}
