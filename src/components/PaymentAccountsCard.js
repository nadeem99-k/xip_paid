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

    return (
        <div className="bg-blue-50/50 p-4 sm:p-8 rounded-[1.75rem] sm:rounded-[2.5rem] border border-blue-50 space-y-5 sm:space-y-6">
            {hasEasypaisa && hasJazzcash && onSelectMethod && (
                <div className="space-y-2">
                    <span className="text-[9px] font-black text-blue-950/40 uppercase tracking-[0.2em] ml-1">Select Payment Method</span>
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                        <button
                            type="button"
                            onClick={() => onSelectMethod('easypaisa')}
                            className={`py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest border-2 transition-all ${
                                selectedMethod === 'easypaisa'
                                    ? 'bg-green-600 text-white border-green-600 shadow-lg shadow-green-600/20'
                                    : 'bg-white text-green-700 border-green-100 hover:border-green-300'
                            }`}
                        >
                            EasyPaisa
                        </button>
                        <button
                            type="button"
                            onClick={() => onSelectMethod('jazzcash')}
                            className={`py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest border-2 transition-all ${
                                selectedMethod === 'jazzcash'
                                    ? 'bg-red-600 text-white border-red-600 shadow-lg shadow-red-600/20'
                                    : 'bg-white text-red-600 border-red-100 hover:border-red-300'
                            }`}
                        >
                            JazzCash
                        </button>
                    </div>
                </div>
            )}

            {hasEasypaisa && (
                <div className="space-y-3 sm:space-y-4">
                    <div className="flex justify-between items-center gap-2">
                        <span className="text-[9px] font-black text-blue-950/40 uppercase tracking-[0.18em]">Payment Method</span>
                        <span className="px-3 py-1 bg-green-50 text-green-600 border border-green-100 rounded-full text-[9px] font-black uppercase tracking-widest shrink-0">EasyPaisa</span>
                    </div>

                    <div className="space-y-2 border-b border-blue-100 pb-5 sm:pb-6">
                        <span className="text-[9px] font-black text-blue-950/40 uppercase tracking-[0.18em] ml-1">Account Number</span>
                        <div className="flex items-center justify-between gap-2 sm:gap-4 bg-white p-2 pl-4 sm:pl-6 pr-2 rounded-2xl sm:rounded-[1.5rem] border border-blue-100 shadow-sm min-w-0">
                            <span className="flex-1 min-w-0 text-lg sm:text-2xl md:text-3xl font-black text-blue-950 tracking-tight font-mono truncate">{paymentInfo.easypaisa}</span>
                            <button
                                type="button"
                                onClick={() => onCopy(paymentInfo.easypaisa, 'easypaisa')}
                                className={`shrink-0 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${copiedField === 'easypaisa' ? 'bg-green-50 text-green-600 border border-green-100' : 'bg-blue-50 text-blue-600 border border-blue-50 hover:bg-blue-100'}`}
                            >
                                {copiedField === 'easypaisa' ? 'Copied!' : 'Copy'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {hasJazzcash && (
                <div className="space-y-3 sm:space-y-4">
                    <div className="flex justify-between items-center gap-2">
                        <span className="text-[9px] font-black text-blue-950/40 uppercase tracking-[0.18em]">Payment Method</span>
                        <span className="px-3 py-1 bg-red-50 text-red-600 border border-red-100 rounded-full text-[9px] font-black uppercase tracking-widest shrink-0">JazzCash</span>
                    </div>

                    <div className="space-y-2 border-b border-blue-100 pb-5 sm:pb-6">
                        <span className="text-[9px] font-black text-blue-950/40 uppercase tracking-[0.18em] ml-1">Account Number</span>
                        <div className="flex items-center justify-between gap-2 sm:gap-4 bg-white p-2 pl-4 sm:pl-6 pr-2 rounded-2xl sm:rounded-[1.5rem] border border-blue-100 shadow-sm min-w-0">
                            <span className="flex-1 min-w-0 text-lg sm:text-2xl md:text-3xl font-black text-blue-950 tracking-tight font-mono truncate">{paymentInfo.jazzcash}</span>
                            <button
                                type="button"
                                onClick={() => onCopy(paymentInfo.jazzcash, 'jazzcash')}
                                className={`shrink-0 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${copiedField === 'jazzcash' ? 'bg-green-50 text-green-600 border border-green-100' : 'bg-blue-50 text-blue-600 border border-blue-50 hover:bg-blue-100'}`}
                            >
                                {copiedField === 'jazzcash' ? 'Copied!' : 'Copy'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {!hasEasypaisa && !hasJazzcash && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-center">
                    <p className="text-xs font-bold text-amber-800">No payment account is configured right now. Please contact support.</p>
                </div>
            )}

            {paymentInfo?.account_name && (
                <div className="space-y-2">
                    <span className="text-[9px] font-black text-blue-950/40 uppercase tracking-[0.18em] ml-1">Account Name</span>
                    <div className="flex items-center justify-between gap-2 sm:gap-4 bg-white p-2 pl-4 sm:pl-6 pr-2 rounded-2xl sm:rounded-[1.5rem] border border-blue-100 shadow-sm min-w-0">
                        <span className="flex-1 min-w-0 text-sm sm:text-lg font-black text-blue-950 uppercase tracking-wider sm:tracking-widest break-words">{paymentInfo.account_name}</span>
                        <button
                            type="button"
                            onClick={() => onCopy(paymentInfo.account_name, 'title')}
                            className={`shrink-0 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${copiedField === 'title' ? 'bg-green-50 text-green-600 border border-green-100' : 'bg-blue-50 text-blue-600 border border-blue-50 hover:bg-blue-100'}`}
                        >
                            {copiedField === 'title' ? 'Copied!' : 'Copy'}
                        </button>
                    </div>
                </div>
            )}

            {children}

            {paymentInfo?.support_number && (() => {
                const rawDigits = String(paymentInfo.support_number).replace(/[^\d]/g, '');
                const waDigits = rawDigits.startsWith('0') ? `92${rawDigits.slice(1)}` : rawDigits;
                const waHref = `https://wa.me/${waDigits}?text=${encodeURIComponent('Hi, I need help with buying coins on XIP AI.')}`;
                return (
                    <div className="pt-4 border-t border-blue-100 flex flex-col items-center gap-2.5 text-center">
                        <p className="text-[10px] font-black text-blue-950/40 uppercase tracking-widest">
                            Need help with payment?
                        </p>
                        <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2.5 px-5 py-3 bg-green-500 hover:bg-green-600 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg shadow-green-500/25 transition-all hover:-translate-y-0.5 active:scale-95"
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
