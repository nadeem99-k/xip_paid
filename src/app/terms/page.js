'use client';

export default function TermsPage() {
    return (
        <div className="pt-28 sm:pt-32 pb-24 px-4 sm:px-6 min-h-screen bg-white text-blue-950">
            <div className="max-w-4xl mx-auto space-y-10 animate-slide-up">
                <div className="space-y-3">
                    <h1 className="text-4xl sm:text-5xl font-black tracking-tighter">
                        Terms of <span className="text-blue-600">Service</span>
                    </h1>
                    <p className="text-blue-900/50 font-bold uppercase tracking-widest text-[10px]">
                        Last updated: 11 December 2026
                    </p>
                </div>

                <div className="max-w-none space-y-8 text-blue-900/75 font-medium leading-relaxed text-sm sm:text-base">
                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">1. Services Provided</h2>
                        <p>XIP AI provides AI-driven image generation and transformation services for users aged 18 and older. These services are provided &quot;as-is&quot; and are subject to coin balances and usage limits.</p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">2. User Conduct</h2>
                        <p>Users must not use the service to generate illegal, non-consensual, defamatory, or harmful content. We reserve the right to suspend or terminate accounts that violate these rules without refund.</p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">3. Payments &amp; Coins</h2>
                        <p>All coin purchases are final once approved and credited. Coins are non-transferable and have no cash value. Coin deductions occur when a generation is processed.</p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">4. Intellectual Property</h2>
                        <p>You retain responsibility and rights to the inputs you upload and outputs created through your account. You grant us a limited license to process and store this data solely to provide the service.</p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">5. Contact</h2>
                        <p>
                            Questions about these Terms can be sent to{' '}
                            <a href="mailto:support@xippro.ai" className="text-blue-600 font-bold hover:underline">
                                support@xippro.ai
                            </a>.
                        </p>
                    </section>
                </div>
            </div>
        </div>
    );
}
