'use client';
import React, { useState } from 'react';

export default function SupportPage() {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [message, setMessage] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [submitted, setSubmitted] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMessage('');

        if (!name.trim() || !email.trim() || !message.trim()) {
            setErrorMessage('Please fill in your name, email address, and message.');
            return;
        }

        setIsSubmitting(true);

        try {
            const res = await fetch('/api/support', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: name.trim(),
                    email: email.trim(),
                    message: message.trim(),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                setSubmitted(true);
                setName('');
                setEmail('');
                setMessage('');
            } else {
                setErrorMessage(data.error || 'Could not send message. Please email support@xippro.ai.');
            }
        } catch (err) {
            setErrorMessage('Connection error. Please try again or email support@xippro.ai.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="pt-28 sm:pt-32 pb-24 px-4 sm:px-6 min-h-screen bg-white text-blue-950">
            <div className="max-w-4xl mx-auto space-y-12 sm:space-y-16 animate-slide-up">
                <div className="space-y-3 sm:space-y-4 text-center">
                    <h1 className="text-4xl sm:text-6xl font-black tracking-tighter">
                        Support{' '}<span className="text-blue-600">Hub</span>
                    </h1>
                    <p className="text-blue-900/40 font-bold uppercase tracking-widest text-[10px]">
                        Neural Node Connection: Stable
                    </p>
                </div>

                <div className="grid md:grid-cols-2 gap-10 sm:gap-16">
                    <div className="space-y-8 sm:space-y-10">
                        <div className="space-y-4">
                            <h2 className="text-2xl font-black">Get in Touch</h2>
                            <p className="text-blue-900/60 font-medium leading-relaxed text-sm sm:text-base">
                                Have questions about your coin balance or technical issues with the studio? Our team is ready to help.
                            </p>
                        </div>

                        <div className="space-y-4 sm:space-y-6">
                            <div className="flex items-center gap-5 p-5 sm:p-6 glass rounded-2xl border-white shadow-sm">
                                <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center text-xl shrink-0">📧</div>
                                <div className="min-w-0">
                                    <p className="text-[10px] font-black uppercase text-blue-600">Support Email</p>
                                    <a href="mailto:support@xippro.ai" className="font-bold text-sm sm:text-base text-blue-950 hover:text-blue-600 break-all">
                                        support@xippro.ai
                                    </a>
                                </div>
                            </div>
                            <div className="flex items-center gap-5 p-5 sm:p-6 glass rounded-2xl border-white shadow-sm">
                                <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center text-xl shrink-0">⏱️</div>
                                <div>
                                    <p className="text-[10px] font-black uppercase text-blue-600">Response Time</p>
                                    <p className="font-bold text-sm">Under 2 Hours</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="glass p-6 sm:p-10 rounded-[2rem] sm:rounded-[2.5rem] border-white shadow-2xl relative overflow-hidden">
                        {submitted ? (
                            <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center space-y-6 animate-fade-in">
                                <div className="w-20 h-20 bg-green-600 text-white rounded-full flex items-center justify-center text-3xl">✓</div>
                                <div className="space-y-2">
                                    <h3 className="text-2xl font-black text-blue-950">Message Sent</h3>
                                    <p className="text-blue-900/60 text-sm font-medium">
                                        Thank you for reaching out. Our team will reply to you from support@xippro.ai soon.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSubmitted(false)}
                                    className="px-5 py-2.5 bg-blue-50 text-blue-600 rounded-xl font-bold uppercase tracking-widest text-[10px] hover:bg-blue-100 transition-colors"
                                >
                                    Send Another Message
                                </button>
                            </div>
                        ) : (
                            <form onSubmit={handleSubmit} className="space-y-5 sm:space-y-6">
                                {errorMessage && (
                                    <div role="alert" className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-xs font-bold">
                                        {errorMessage}
                                    </div>
                                )}
                                <div className="space-y-2">
                                    <label htmlFor="support-name" className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-900/40 ml-2">Your Name</label>
                                    <input
                                        id="support-name"
                                        name="name"
                                        type="text"
                                        required
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        className="w-full h-14 bg-white border border-blue-100 rounded-2xl px-5 focus:border-blue-500 focus:outline-none transition-all text-sm"
                                        placeholder="Your full name"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label htmlFor="support-email" className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-900/40 ml-2">Email Address</label>
                                    <input
                                        id="support-email"
                                        name="email"
                                        type="email"
                                        required
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="w-full h-14 bg-white border border-blue-100 rounded-2xl px-5 focus:border-blue-500 focus:outline-none transition-all text-sm"
                                        placeholder="Enter your email address"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label htmlFor="support-message" className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-900/40 ml-2">Message</label>
                                    <textarea
                                        id="support-message"
                                        name="message"
                                        required
                                        value={message}
                                        onChange={(e) => setMessage(e.target.value)}
                                        className="w-full h-32 bg-white border border-blue-100 rounded-2xl p-5 focus:border-blue-500 focus:outline-none transition-all resize-none text-sm"
                                        placeholder="Describe your question or issue..."
                                    ></textarea>
                                </div>
                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="w-full h-14 sm:h-16 bg-blue-600 text-white rounded-2xl font-black text-xs uppercase tracking-[0.25em] sm:tracking-[0.4em] hover:bg-blue-700 transition-all shadow-xl shadow-blue-600/20 active:scale-95 disabled:opacity-50"
                                >
                                    {isSubmitting ? 'Sending...' : 'Send Message'}
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
