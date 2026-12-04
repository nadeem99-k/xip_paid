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
        <div className="bg-blue-50/50 p-8 rounded-[2.5rem] border border-blue-50 space-y-6">
            {hasEasypaisa && hasJazzcash && onSelectMethod && (
                <div className="space-y-2">
                    <span className="text-[9px] font-black text-blue-950/30 uppercase tracking-[0.2em] ml-2">Select Payment Method</span>
                    <div className="grid grid-cols-2 gap-3">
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
                <div className="space-y-4">
                    <div className="flex justify-between items-center">
                        <span className="text-[9px] font-black text-blue-950/30 uppercase tracking-[0.2em]">Payment Method</span>
                        <span className="px-3 py-1 bg-green-50 text-green-600 border border-green-100 rounded-full text-[9px] font-black uppercase tracking-widest">EasyPaisa</span>
                    </div>

                    <div className="space-y-2 border-b border-blue-100 pb-6">
                        <span className="text-[9px] font-black text-blue-950/30 uppercase tracking-[0.2em] ml-2">Account Number</span>
                        <div className="flex items-center gap-4 bg-white p-2 pl-6 pr-2 rounded-[1.5rem] border border-blue-100 shadow-sm">
                            <span className="flex-1 text-2xl md:text-3xl font-black text-blue-950 tracking-tighter font-mono">{paymentInfo.easypaisa}</span>
                            <button
                                type="button"
                                onClick={() => onCopy(paymentInfo.easypaisa, 'easypaisa')}
                                className={`px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${copiedField === 'easypaisa' ? 'bg-green-50 text-green-600 border border-green-100' : 'bg-blue-50 text-blue-600 border border-blue-50 hover:bg-blue-100'}`}
                            >
                                {copiedField === 'easypaisa' ? 'Copied!' : 'Copy'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {hasJazzcash && (
                <div className="space-y-4">
                    <div className="flex justify-between items-center">
                        <span className="text-[9px] font-black text-blue-950/30 uppercase tracking-[0.2em]">Payment Method</span>
                        <span className="px-3 py-1 bg-red-50 text-red-600 border border-red-100 rounded-full text-[9px] font-black uppercase tracking-widest">JazzCash</span>
                    </div>

                    <div className="space-y-2 border-b border-blue-100 pb-6">
                        <span className="text-[9px] font-black text-blue-950/30 uppercase tracking-[0.2em] ml-2">Account Number</span>
                        <div className="flex items-center gap-4 bg-white p-2 pl-6 pr-2 rounded-[1.5rem] border border-blue-100 shadow-sm">
                            <span className="flex-1 text-2xl md:text-3xl font-black text-blue-950 tracking-tighter font-mono">{paymentInfo.jazzcash}</span>
                            <button
                                type="button"
                                onClick={() => onCopy(paymentInfo.jazzcash, 'jazzcash')}
                                className={`px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${copiedField === 'jazzcash' ? 'bg-green-50 text-green-600 border border-green-100' : 'bg-blue-50 text-blue-600 border border-blue-50 hover:bg-blue-100'}`}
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
                    <span className="text-[9px] font-black text-blue-950/30 uppercase tracking-[0.2em] ml-2">Account Name</span>
                    <div className="flex items-center gap-4 bg-white p-2 pl-6 pr-2 rounded-[1.5rem] border border-blue-100 shadow-sm">
                        <span className="flex-1 text-lg font-black text-blue-950 uppercase tracking-widest">{paymentInfo.account_name}</span>
                        <button
                            type="button"
                            onClick={() => onCopy(paymentInfo.account_name, 'title')}
                            className={`px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${copiedField === 'title' ? 'bg-green-50 text-green-600 border border-green-100' : 'bg-blue-50 text-blue-600 border border-blue-50 hover:bg-blue-100'}`}
                        >
                            {copiedField === 'title' ? 'Copied!' : 'Copy'}
                        </button>
                    </div>
                </div>
            )}

            {children}

            {paymentInfo?.support_number && (
                <div className="pt-4 border-t border-blue-100 text-center">
                    <p className="text-[10px] font-black text-blue-950/40 uppercase tracking-widest">
                        Need help? Call: <a href={`tel:${paymentInfo.support_number}`} className="text-blue-600 hover:underline font-mono font-bold">{paymentInfo.support_number}</a>
                    </p>
                </div>
            )}
        </div>
    );
}
