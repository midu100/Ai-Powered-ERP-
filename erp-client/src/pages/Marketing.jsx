import React, { useState } from 'react'
import toast from 'react-hot-toast'
import {
    HiOutlineMegaphone,
    HiOutlineSparkles,
    HiOutlineClipboard,
    HiOutlinePaperAirplane,
    HiOutlineCheck,
} from 'react-icons/hi2'
import {
    useGetCampaignsQuery,
    useUpdateCampaignMutation,
    useLazyGetSendPayloadQuery,
    useMarkCampaignSentMutation,
} from '../store/api/aiApi'
import {
    PageHead,
    EmptyState,
    ErrorState,
    CardSkeleton,
    StatusPill,
    Modal,
} from '../components/common/Ui'
import CampaignForm from '../components/forms/CampaignForm'
import { useT } from '../lib/useT'

// ====== SMS-er 160 character-ta karigori simaboddhota, opinion noy.
// Tai eta UI te sposhto dekhano hoy, chhoto kore niche noy.
const SMS_LIMIT = 160

// ============= AI Marketing Assistant (Feature #13) =========
// AI copy likhe, kintu KI niye likhbe seta deterministic — server nijei khali
// unit / at-risk tenant / bokeya-r talika ber kore fact hisebe pathay. Tai copy
// te kokhono emon kono chhaR ba subidha-r kotha ashbe na ja sotti noy.
const Marketing = () => {
    const { t, num, date, localName } = useT()

    const [creating, setCreating] = useState(false)
    const [sending, setSending] = useState(null)
    const [copied, setCopied] = useState(null)

    const { data, isLoading, error, refetch } = useGetCampaignsQuery({ limit: 50 })
    const [updateCampaign] = useUpdateCampaignMutation()
    const [fetchPayload, { data: payload, isFetching: payloadLoading }] = useLazyGetSendPayloadQuery()
    const [markSent] = useMarkCampaignSentMutation()

    const campaigns = data?.data || []


    const handleApprove = async (campaign) => {
        try {
            const result = await updateCampaign({ id: campaign._id, status: 'approved' }).unwrap()
            toast.success(result.message)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    const handleCopy = async (campaign) => {
        try {
            await navigator.clipboard.writeText(campaign.content)
            setCopied(campaign._id)
            setTimeout(() => setCopied(null), 1600)
        } catch {
            // clipboard permission nai — text ta to dekha-i jachhe
            toast.error(t('campaign.copyFailed'))
        }
    }

    const openSend = async (campaign) => {
        setSending(campaign)
        try {
            await fetchPayload(campaign._id).unwrap()
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
            setSending(null)
        }
    }

    const handleMarkSent = async () => {
        try {
            const result = await markSent({ id: sending._id }).unwrap()
            toast.success(result.message)
            setSending(null)
        } catch (err) {
            toast.error(err?.data?.message || t('common.retry'))
        }
    }

    if (error) return <ErrorState error={error} onRetry={refetch} />

    return (
        <>
            <PageHead title={t('nav.marketing')} hint={t('campaign.hint')}>
                <button onClick={() => setCreating(true)} className="btn btn-lime btn-sm">
                    <HiOutlineSparkles className="text-[16px]" />
                    {t('campaign.generate')}
                </button>
            </PageHead>

            {isLoading ? (
                <CardSkeleton rows={5} />
            ) : campaigns.length === 0 ? (
                <EmptyState
                    icon={HiOutlineMegaphone}
                    title={t('campaign.noneTitle')}
                    hint={t('campaign.noneHint')}
                    action={
                        <button onClick={() => setCreating(true)} className="btn btn-lime btn-sm">
                            {t('campaign.generate')}
                        </button>
                    }
                />
            ) : (
                <div className="grid lg:grid-cols-2 gap-4">
                    {campaigns.map((campaign) => {
                        const overLimit =
                            campaign.channel === 'sms' && campaign.characterCount > SMS_LIMIT

                        return (
                            <div key={campaign._id} className="card-ai p-4 sm:p-5 animate-rise">
                                <div className="flex items-start justify-between gap-3 mb-3">
                                    <div className="min-w-0">
                                        <p className="text-[14px] font-bold text-ink truncate">
                                            {t(`campaign.purpose.${campaign.purpose}`)}
                                        </p>
                                        <p className="mt-0.5 text-[11.5px] text-ink-faint">
                                            {campaign.code} · {date(campaign.createdAt)}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <span className="badge badge-accent capitalize">{campaign.channel}</span>
                                        <StatusPill status={campaign.status} />
                                    </div>
                                </div>

                                {/* ====== AI-r lekha ta hubohu, kono formatting chara —
                                         jemon dekhchhe temon-i copy hobe */}
                                <p className="whitespace-pre-wrap rounded-[10px] bg-surface px-3.5 py-3 text-[13.5px] leading-relaxed text-ink">
                                    {campaign.content}
                                </p>

                                <div className="mt-3 flex items-center justify-between gap-3 flex-wrap">
                                    <span
                                        className={`num text-[11.5px] font-semibold ${
                                            overLimit ? 'text-alert' : 'text-ink-faint'
                                        }`}
                                    >
                                        {num(campaign.characterCount)}
                                        {campaign.channel === 'sms' && ` / ${num(SMS_LIMIT)}`}
                                        {overLimit && ` · ${t('campaign.tooLong')}`}
                                    </span>

                                    <div className="flex items-center gap-2">
                                        <button onClick={() => handleCopy(campaign)} className="btn btn-ghost btn-sm">
                                            {copied === campaign._id ? (
                                                <HiOutlineCheck className="text-[15px] text-money" />
                                            ) : (
                                                <HiOutlineClipboard className="text-[15px]" />
                                            )}
                                            {t('common.copy')}
                                        </button>

                                        {campaign.status === 'draft' && (
                                            <button
                                                onClick={() => handleApprove(campaign)}
                                                className="btn btn-primary btn-sm"
                                            >
                                                {t('common.approve')}
                                            </button>
                                        )}

                                        {campaign.status === 'approved' && (
                                            <button
                                                onClick={() => openSend(campaign)}
                                                className="btn btn-lime btn-sm"
                                            >
                                                <HiOutlinePaperAirplane className="text-[15px]" />
                                                {t('campaign.send')}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {(campaign.audience || []).length > 0 && (
                                    <p className="mt-2.5 text-[11.5px] text-ink-faint">
                                        {t('campaign.audience', { count: num(campaign.audience.length) })}
                                    </p>
                                )}
                            </div>
                        )
                    })}
                </div>
            )}

            <CampaignForm open={creating} onClose={() => setCreating(false)} />

            {/* ====== Pathanor talika. Sotti-i pathay na — protita prapok-er
                     nijer text ar WhatsApp link dey, user nijei pathay.
                     Bulk sending-er jonno provider account lagbe. */}
            <Modal
                open={Boolean(sending)}
                onClose={() => setSending(null)}
                title={t('campaign.send')}
                width="max-w-2xl"
                footer={
                    <>
                        <button onClick={() => setSending(null)} className="btn btn-ghost btn-sm">
                            {t('common.close')}
                        </button>
                        <button onClick={handleMarkSent} className="btn btn-primary btn-sm">
                            {t('campaign.markSent')}
                        </button>
                    </>
                }
            >
                <p className="mb-4 rounded-[10px] bg-sunken px-3.5 py-2.5 text-[13px] text-ink-soft leading-relaxed">
                    {t('campaign.sendHint')}
                </p>

                {payloadLoading ? (
                    <CardSkeleton rows={4} />
                ) : (
                    <div className="space-y-2.5">
                        {(payload?.data?.recipients || []).map((recipient, index) => (
                            <div key={index} className="card px-3.5 py-3">
                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-[13.5px] font-semibold text-ink">
                                        {localName(recipient)}
                                        <span className="num ml-2 text-[11.5px] font-normal text-ink-faint">
                                            {recipient.phone}
                                        </span>
                                    </span>

                                    {recipient.whatsappLink && (
                                        <a
                                            href={recipient.whatsappLink}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="btn btn-money btn-sm shrink-0"
                                        >
                                            WhatsApp
                                        </a>
                                    )}
                                </div>
                                <p className="mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-soft">
                                    {recipient.text}
                                </p>
                            </div>
                        ))}

                        {!payloadLoading && !(payload?.data?.recipients || []).length && (
                            <p className="text-[13px] text-ink-faint">{t('common.noData')}</p>
                        )}
                    </div>
                )}
            </Modal>
        </>
    )
}

export default Marketing
