'use client';

export default function PaymentAccountsCard({
    paymentInfo,
    selectedMethod,
    onSelectMethod,
    copiedField,
    onCopy,
    children
}) {
    const hasEasypaisa = Boolean(paymentInfo?.easypaisa);
    const hasJazzcash = Boolean(paymentInfo?.jazzcash);
    const activeMethod =
        hasEasypaisa && hasJazzcash
            ? (selectedMethod === 'jazzcash' ? 'jazzcash' : 'easypaisa')
            : hasEasypaisa
                ? 'easypaisa'
                : hasJazzcash
                    ? 'jazzcash'
                    : null;

    const isEasyPaisa = activeMethod === 'easypaisa';
    const activeNumber = isEasyPaisa ? paymentInfo?.easypaisa : paymentInfo?.jazzcash;
    const activeLabel = isEasyPaisa ? 'EasyPaisa' : 'JazzCash';
    const activeCopyKey = isEasyPaisa ? 'easypaisa' : 'jazzcash';

    return (
        <div className="bg-gradient-to-br from-slate-50 to-blue-50/50 p-5 sm:p-7 rounded-[2rem] sm:rounded-[2.5rem] border border-blue-100/80 shadow-sm space-y-5 sm:space-y-6">
            {hasEasypaisa && hasJazzcash && onSelectMethod && (
                <div className="space-y-2.5">
                    <span className="text-[10px] font-black text-blue-950/45 uppercase tracking-[0.22em] ml-1">
                        Select Payment Method
                    </span>
                    <div className="grid grid-cols-2 gap-2.5 p-1.5 bg-white/90 rounded-2xl border border-blue-100/80 shadow-inner">
                        <button
                            type="button"
                            onClick={() => onSelectMethod('easypaisa')}
                            className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all duration-300 ${
                                activeMethod === 'easypaisa'
                                    ? 'bg-gradient-to-r from-emerald-600 to-green-500 text-white shadow-lg shadow-emerald-600/25 scale-[1.01]'
                                    : 'text-emerald-700/80 hover:bg-emerald-50'
                            }`}
                        >
                            <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black ${activeMethod === 'easypaisa' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'}`}>
                                ep
                            </span>
                            <span>EasyPaisa</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => onSelectMethod('jazzcash')}
                            className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all duration-300 ${
                                activeMethod === 'jazzcash'
                                    ? 'bg-gradient-to-r from-rose-600 to-red-500 text-white shadow-lg shadow-rose-600/25 scale-[1.01]'
                                    : 'text-rose-700/80 hover:bg-rose-50'
                            }`}
                        >
                            <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black ${activeMethod === 'jazzcash' ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700'}`}>
                                JC
                            </span>
                            <span>JazzCash</span>
                        </button>
                    </div>
                </div>
            )}

            {activeMethod && activeNumber ? (
                <div
                    className={`rounded-[1.75rem] border overflow-hidden shadow-md transition-all duration-300 bg-white ${
                        isEasyPaisa ? 'border-emerald-200/80 shadow-emerald-950/5' : 'border-rose-200/80 shadow-rose-950/5'
                    }`}
                >
                    {/* Modern Brand Header */}
                    <div
                        className={`px-5 py-4 flex items-center justify-between gap-3 text-white ${
                            isEasyPaisa
                                ? 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500'
                                : 'bg-gradient-to-r from-rose-600 via-red-500 to-orange-500'
                        }`}
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md border border-white/25 flex items-center justify-center text-sm font-black shrink-0">
                                {isEasyPaisa ? 'ep' : 'JC'}
                            </div>
                            <div className="min-w-0">
                                <p className="text-[9px] font-black uppercase tracking-[0.22em] text-white/80">
                                    Send Money Via
                                </p>
                                <p className="text-base sm:text-lg font-black tracking-tight leading-tight truncate">
                                    {activeLabel}
                                </p>
                            </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-md border border-white/25 text-[9px] font-black uppercase tracking-widest shrink-0">
                            Selected
                        </span>
                    </div>

                    {/* Account Details */}
                    <div className="p-4 sm:p-6 space-y-4">
                        <div className="space-y-1.5">
                            <span className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] ml-1">
                                {activeLabel} Account Number
                            </span>
                            <div className="flex items-center justify-between gap-2 sm:gap-3 bg-slate-50 p-2 pl-4 sm:pl-5 pr-2 rounded-2xl border border-slate-200/80 min-w-0">
                                <span className="flex-1 min-w-0 text-lg sm:text-2xl font-black text-slate-900 tracking-tight font-mono truncate">
                                    {activeNumber}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onCopy(activeNumber, activeCopyKey)}
                                    className={`shrink-0 px-3.5 sm:px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 ${
                                        copiedField === activeCopyKey
                                            ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                                            : isEasyPaisa
                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                                : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                                    }`}
                                >
                                    {copiedField === activeCopyKey ? 'Copied!' : 'Copy'}
                                </button>
                            </div>
                        </div>

                        {paymentInfo?.account_name && (
                            <div className="space-y-1.5">
                                <span className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] ml-1">
                                    Account Holder Name
                                </span>
                                <div className="flex items-center justify-between gap-2 sm:gap-3 bg-slate-50 p-2 pl-4 sm:pl-5 pr-2 rounded-2xl border border-slate-200/80 min-w-0">
                                    <span className="flex-1 min-w-0 text-sm sm:text-base font-black text-slate-900 uppercase tracking-wider break-words">
                                        {paymentInfo.account_name}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => onCopy(paymentInfo.account_name, 'title')}
                                        className={`shrink-0 px-3.5 sm:px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 ${
                                            copiedField === 'title'
                                                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                                                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                                        }`}
                                    >
                                        {copiedField === 'title' ? 'Copied!' : 'Copy'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            ) : (
                <div className="p-5 bg-amber-50 border border-amber-200 rounded-2xl text-center">
                    <p className="text-xs font-bold text-amber-800">No payment account is configured right now. Please contact support.</p>
                </div>
            )}

            {children}

            {paymentInfo?.support_number && (() => {
                const rawDigits = String(paymentInfo.support_number).replace(/[^\d]/g, '');
                const waDigits = rawDigits.startsWith('0') ? `92${rawDigits.slice(1)}` : rawDigits;
                const waHref = `https://wa.me/${waDigits}?text=${encodeURIComponent('Hi, I need help with buying coins on XIP AI.')}`;
                return (
                    <div className="pt-4 border-t border-blue-100/80 flex flex-col items-center gap-2.5 text-center">
                        <p className="text-[10px] font-black text-blue-950/40 uppercase tracking-widest">
                            Need help with payment?
                        </p>
                        <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2.5 px-5 py-3 bg-gradient-to-r from-green-600 to-emerald-500 hover:brightness-105 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg shadow-green-500/25 transition-all hover:-translate-y-0.5 active:scale-95"
                        >
                            <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                            </svg>
                            <span>WhatsApp Help • {paymentInfo.support_number}</span>
                        </a>
                    </div>
                );
            })()}
        </div>
    );
}
