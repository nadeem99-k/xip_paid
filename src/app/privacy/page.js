'use client';

export default function PrivacyPage() {
    return (
        <div className="pt-28 sm:pt-32 pb-24 px-4 sm:px-6 min-h-screen bg-white text-blue-950">
            <div className="max-w-4xl mx-auto space-y-10 animate-slide-up">
                <div className="space-y-3">
                    <h1 className="text-4xl sm:text-5xl font-black tracking-tighter">
                        Privacy <span className="text-blue-600">Policy</span>
                    </h1>
                    <p className="text-blue-900/50 font-bold uppercase tracking-widest text-[10px]">
                        Last updated: 11 December 2026
                    </p>
                </div>

                <div className="max-w-none space-y-8 text-blue-900/75 font-medium leading-relaxed text-sm sm:text-base">
                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">1. What Data We Collect</h2>
                        <p>
                            When you use XIP AI, we collect only the information needed to run your account and generate your images:
                        </p>
                        <ul className="list-disc pl-5 space-y-1.5">
                            <li><strong>Google login details:</strong> Your name, email address, and profile photo provided by Google when you sign in.</li>
                            <li><strong>Uploaded photos:</strong> The photos you upload to create or edit images in the studio.</li>
                            <li><strong>Payment screenshots:</strong> The payment proof image and transfer details you submit when buying coins.</li>
                        </ul>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">2. How We Use It</h2>
                        <p>
                            We use your information to sign you into your account, generate your requested AI photos, keep your private generation history, verify coin payments, and reply to your support messages. We do not sell your personal data or use your uploaded photos to train public AI models.
                        </p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">3. How Long We Store It</h2>
                        <p>
                            Your account details, saved generation history, and payment logs are kept while your account remains active or until you ask us to delete them.
                        </p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">4. Third-Party Services</h2>
                        <p>
                            We use trusted third-party services to operate XIP AI: <strong>Supabase</strong> (authentication and database storage), <strong>Google</strong> (account login), <strong>Vercel</strong> (website hosting), and <strong>EasyPaisa / JazzCash</strong> (manual payment transfers). Each service processes only the data needed for its role.
                        </p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">5. 18+ Only</h2>
                        <p>
                            XIP AI is strictly for adults aged 18 and older. By creating an account or using the studio, you confirm that you are at least 18 years old. We do not knowingly collect data from anyone under 18.
                        </p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">6. Your Rights</h2>
                        <p>
                            You have the right to access your account information and to request full deletion of your personal data, uploaded photos, and saved generations at any time by contacting us at{' '}
                            <a href="mailto:support@xippro.ai" className="text-blue-600 font-bold hover:underline">
                                support@xippro.ai
                            </a>.
                        </p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">7. Cookies</h2>
                        <p>
                            We use essential cookies to keep you signed in securely and to remember referral codes if you visit through a friend&apos;s invite link. We do not use third-party advertising cookies.
                        </p>
                    </section>

                    <section className="space-y-2.5">
                        <h2 className="text-xl sm:text-2xl font-black text-blue-950">8. Contact</h2>
                        <p>
                            If you have any questions about this Privacy Policy or want your data and photos deleted, contact us at{' '}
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
