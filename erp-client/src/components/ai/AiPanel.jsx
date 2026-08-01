import React, { useState, useRef, useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigate } from 'react-router'
import toast from 'react-hot-toast'
import {
    HiXMark,
    HiOutlinePaperAirplane,
    HiOutlineMicrophone,
    HiOutlineSparkles,
    HiOutlineChevronDown,
    HiOutlineUserGroup,
} from 'react-icons/hi2'
import { selectAiPanelOpen, toggleAiPanel, selectLang } from '../../store/slices/uiSlice'
import { useAskMutation, useAskAgentsMutation, useParseTextMutation } from '../../store/api/aiApi'
import { useT } from '../../lib/useT'

// ====== Web Speech API — browser-er nijer, kono API cost nai (Feature #15).
// Chrome/Edge e ache, Firefox e nai — tai agei check kore button lukai.
const SpeechRecognition =
    typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)

// ============= AI panel =========
// Dan dik theke slide kore ashe, page palte hoy na — tai kaj-er majhe
// prosno kora jay.
//
// Duita mode:
//   "প্রশ্ন"  → chat (#1) / multi-agent (#21)
//   "লিখে রাখুন" → NL entry (#2) — draft toiri hoy, sorasori post hoy na
const AiPanel = () => {
    const dispatch = useDispatch()
    const navigate = useNavigate()
    const open = useSelector(selectAiPanelOpen)
    const lang = useSelector(selectLang)
    const { t } = useT()

    const [mode, setMode] = useState('ask')
    const [text, setText] = useState('')
    const [messages, setMessages] = useState([])
    const [listening, setListening] = useState(false)
    const [openSource, setOpenSource] = useState(null)

    const scrollRef = useRef(null)
    const recognitionRef = useRef(null)

    const [ask, { isLoading: asking }] = useAskMutation()
    const [askAgents, { isLoading: askingAgents }] = useAskAgentsMutation()
    const [parseText, { isLoading: parsing }] = useParseTextMutation()

    const busy = asking || askingAgents || parsing

    // ====== Notun message ashle niche scroll
    useEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
    }, [messages])

    // ====== Panel bondho korle mic-o bondho — na hole background e shune thake
    useEffect(() => {
        if (!open && recognitionRef.current) {
            recognitionRef.current.stop()
            setListening(false)
        }
    }, [open])

    const startVoice = () => {
        if (!SpeechRecognition) {
            toast.error(t('ai.voiceUnsupported'))
            return
        }

        const recognition = new SpeechRecognition()
        // ====== Bangla mode e bn-BD — Bangla kotha thik dhorte ei ta joruri
        recognition.lang = lang === 'bn' ? 'bn-BD' : 'en-US'
        recognition.interimResults = true
        recognition.continuous = false

        recognition.onresult = (event) => {
            const transcript = Array.from(event.results)
                .map((result) => result[0].transcript)
                .join('')
            setText(transcript)
        }
        recognition.onerror = () => setListening(false)
        recognition.onend = () => setListening(false)

        recognitionRef.current = recognition
        recognition.start()
        setListening(true)
    }

    const stopVoice = () => {
        recognitionRef.current?.stop()
        setListening(false)
    }

    const handleAsk = async (question, useAgents = false) => {
        const value = String(question || text).trim()
        if (!value || busy) return

        setText('')
        setMessages((prev) => [...prev, { role: 'user', content: value }])

        try {
            const result = useAgents
                ? await askAgents({ question: value }).unwrap()
                : await ask({ question: value }).unwrap()

            setMessages((prev) => [
                ...prev,
                {
                    role: 'assistant',
                    content: result.data?.answer || result.message,
                    sources: result.data?.sources,
                    toolsUsed: result.data?.toolsUsed,
                    agents: result.data?.agents,
                },
            ])
        } catch (err) {
            const message = err?.data?.message || t('common.retry')
            setMessages((prev) => [...prev, { role: 'assistant', content: message, isError: true }])
        }
    }

    // ====== NL entry — draft banay, tarpor approval page e pathay (Decision 4)
    const handleEntry = async () => {
        const value = text.trim()
        if (!value || busy) return

        setText('')

        try {
            const result = await parseText({ text: value, source: listening ? 'voice' : 'text' }).unwrap()

            if (!result.data?.understood) {
                setMessages((prev) => [
                    ...prev,
                    { role: 'user', content: value },
                    { role: 'assistant', content: result.message, isError: true },
                ])
                return
            }

            toast.success(result.message)
            dispatch(toggleAiPanel(false))
            navigate('/ai/actions')
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    const submit = () => (mode === 'ask' ? handleAsk() : handleEntry())

    const suggestions = ['ai.suggestion1', 'ai.suggestion2', 'ai.suggestion3', 'ai.suggestion4']

    return (
        <>
            {open && (
                <div
                    className="fixed inset-0 z-40"
                    style={{ background: 'rgb(15 17 21 / 0.35)' }}
                    onClick={() => dispatch(toggleAiPanel(false))}
                />
            )}

            <aside
                className={`fixed z-50 inset-y-0 right-0 w-full sm:w-[440px] flex flex-col border-l border-line
                            transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
                style={{ backgroundColor: 'var(--color-surface)' }}
            >
                {/* ====== Head */}
                <div className="h-16 px-4 flex items-center justify-between border-b border-line shrink-0">
                    <span className="ai-mark text-[13px]">
                        <HiOutlineSparkles className="text-[16px]" />
                        {t('ai.title')}
                    </span>

                    <button onClick={() => dispatch(toggleAiPanel(false))} className="btn-icon">
                        <HiXMark className="text-xl" />
                    </button>
                </div>

                {/* ====== Mode */}
                <div className="px-4 py-3 border-b border-line shrink-0">
                    <div className="segment w-full">
                        <button
                            onClick={() => setMode('ask')}
                            className={`segment-item flex-1 ${mode === 'ask' ? 'segment-item-on' : ''}`}
                        >
                            {t('ai.title')}
                        </button>
                        <button
                            onClick={() => setMode('entry')}
                            className={`segment-item flex-1 ${mode === 'entry' ? 'segment-item-on' : ''}`}
                        >
                            {t('ai.entryPlaceholder').replace('…', '')}
                        </button>
                    </div>
                </div>

                {/* ====== Thread */}
                <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                    {!messages.length && (
                        <div className="pt-6 text-center">
                            <span className="grid place-items-center h-12 w-12 mx-auto rounded-full bg-accent-soft text-accent-deep">
                                <HiOutlineSparkles className="text-[22px]" />
                            </span>
                            <p className="mt-3.5 text-[15px] font-bold text-ink">{t('ai.emptyTitle')}</p>
                            <p className="mt-1 text-[12.5px] text-ink-soft">{t('ai.emptyHint')}</p>

                            <div className="mt-5 space-y-2">
                                {suggestions.map((key) => (
                                    <button
                                        key={key}
                                        onClick={() => handleAsk(t(key))}
                                        className="w-full text-left px-3.5 py-2.5 rounded-[10px] border border-line
                                                   text-[13px] text-ink-soft hover:border-accent hover:text-ink
                                                   transition-colors duration-150"
                                    >
                                        {t(key)}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {messages.map((message, index) => (
                        <div
                            key={index}
                            className={`animate-rise ${message.role === 'user' ? 'flex justify-end' : ''}`}
                        >
                            {message.role === 'user' ? (
                                <p className="max-w-[85%] rounded-[14px] rounded-br-[4px] bg-espresso px-3.5 py-2.5 text-[13.5px] text-white">
                                    {message.content}
                                </p>
                            ) : (
                                <div
                                    className={`card-ai p-3.5 ${message.isError ? '!border-alert/30' : ''}`}
                                >
                                    <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap text-ink">
                                        {message.content}
                                    </p>

                                    {/* ====== Explainability — AI ki dekhe bollo, user jachai korte pare */}
                                    {message.toolsUsed?.length > 0 && (
                                        <button
                                            onClick={() => setOpenSource(openSource === index ? null : index)}
                                            className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-bold text-ink-faint hover:text-accent-deep"
                                        >
                                            <HiOutlineChevronDown
                                                className={`text-[13px] transition-transform ${openSource === index ? 'rotate-180' : ''}`}
                                            />
                                            {t('ai.sources')} · {message.toolsUsed.join(', ')}
                                        </button>
                                    )}

                                    {openSource === index && message.sources?.length > 0 && (
                                        <pre className="mt-2 max-h-52 overflow-auto rounded-[10px] bg-sunken p-2.5 text-[10.5px] leading-relaxed text-ink-soft">
                                            {JSON.stringify(message.sources, null, 1)}
                                        </pre>
                                    )}

                                    {/* ====== Multi-agent hole ke ki bollo */}
                                    {message.agents?.length > 0 && (
                                        <div className="mt-3 space-y-1.5 border-t border-line pt-2.5">
                                            {message.agents
                                                .filter((agent) => agent.answer)
                                                .map((agent) => (
                                                    <p key={agent.agent} className="text-[11.5px] text-ink-soft">
                                                        <span className="badge badge-mute mr-1.5">
                                                            {t(`agent.${agent.agent}`) !== `agent.${agent.agent}`
                                                                ? t(`agent.${agent.agent}`)
                                                                : agent.agent}
                                                        </span>
                                                        {agent.answer}
                                                    </p>
                                                ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    ))}

                    {busy && (
                        <div className="card-ai p-3.5">
                            <p className="text-[13px] text-ink-faint animate-pulse-soft">{t('ai.thinking')}</p>
                        </div>
                    )}
                </div>

                {/* ====== Composer */}
                <div className="px-4 py-3 border-t border-line shrink-0">
                    {mode === 'ask' && messages.length > 0 && (
                        <button
                            onClick={() => handleAsk(messages.findLast((m) => m.role === 'user')?.content, true)}
                            disabled={busy}
                            className="btn btn-ghost btn-sm mb-2.5 w-full"
                        >
                            <HiOutlineUserGroup className="text-[15px]" />
                            {t('ai.askAgents')}
                        </button>
                    )}

                    <div className="flex items-end gap-2">
                        <textarea
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            onKeyDown={(event) => {
                                // ====== Enter pathay, Shift+Enter notun line
                                if (event.key === 'Enter' && !event.shiftKey) {
                                    event.preventDefault()
                                    submit()
                                }
                            }}
                            rows={1}
                            placeholder={
                                listening
                                    ? t('ai.listening')
                                    : mode === 'ask'
                                      ? t('ai.placeholder')
                                      : t('ai.entryPlaceholder')
                            }
                            className="textarea !min-h-[46px] max-h-32 flex-1 !py-3"
                        />

                        {SpeechRecognition && (
                            <button
                                onClick={listening ? stopVoice : startVoice}
                                className={`btn-icon h-[46px] w-[46px] shrink-0 ${listening ? '!bg-alert-soft !text-alert animate-pulse-soft' : ''}`}
                                title={t('ai.listening')}
                            >
                                <HiOutlineMicrophone className="text-[19px]" />
                            </button>
                        )}

                        <button
                            onClick={submit}
                            disabled={!text.trim() || busy}
                            className="btn btn-primary h-[46px] w-[46px] !px-0 shrink-0"
                        >
                            <HiOutlinePaperAirplane className="text-[17px]" />
                        </button>
                    </div>
                </div>
            </aside>
        </>
    )
}

export default AiPanel
