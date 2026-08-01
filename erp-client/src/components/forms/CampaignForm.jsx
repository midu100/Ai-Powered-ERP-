import React from 'react'
import toast from 'react-hot-toast'
import { HiOutlineSparkles } from 'react-icons/hi2'
import { useGenerateCampaignMutation } from '../../store/api/aiApi'
import { FormModal, ChoiceRow, FormNote } from '../form/Fields'
import { useForm } from '../form/useForm'
import { useT } from '../../lib/useT'

export const CAMPAIGN_PURPOSES = ['vacantUnit', 'retention', 'winBack', 'rentReminder']
export const CAMPAIGN_CHANNELS = ['facebook', 'whatsapp', 'sms', 'email', 'listing']
export const CAMPAIGN_TONES = ['friendly', 'professional', 'urgent']

// ============= AI marketing copy toiri =========
//
// AI lekhata likhe, kintu KI niye likhbe seta deterministic — server nijei khali
// unit / at-risk tenant / bokeya-r talika ber kore fact hisebe pathay. Tai copy-te
// kokhono emon chhaR ba subidha-r kotha ashbe na ja sotti noy.
const CampaignForm = ({ open, onClose }) => {
    const { t } = useT()
    const { values, set, error, reset, submit } = useForm({
        purpose: 'vacantUnit',
        channel: 'facebook',
        tone: 'friendly',
    })

    const [generate, { isLoading }] = useGenerateCampaignMutation()

    const close = () => {
        reset()
        onClose()
    }

    const handleSubmit = async () => {
        const ok = await submit(async () => {
            const result = await generate(values).unwrap()
            toast.success(result.message)
        })

        if (ok) close()
    }

    return (
        <FormModal
            open={open}
            onClose={close}
            title={t('campaign.generate')}
            error={error}
            submitTone="btn-lime"
            submitLabel={t('campaign.generate')}
            onSubmit={handleSubmit}
            busy={isLoading}
        >
            <div className="space-y-4">
                <ChoiceRow
                    label={t('campaign.purposeLabel')}
                    options={CAMPAIGN_PURPOSES.map((value) => ({
                        value,
                        label: t(`campaign.purpose.${value}`),
                    }))}
                    value={values.purpose}
                    onChange={(purpose) => set('purpose', purpose)}
                />

                <ChoiceRow
                    label={t('campaign.channel')}
                    options={CAMPAIGN_CHANNELS}
                    value={values.channel}
                    onChange={(channel) => set('channel', channel)}
                />

                <ChoiceRow
                    label={t('campaign.tone')}
                    options={CAMPAIGN_TONES.map((value) => ({
                        value,
                        label: t(`campaign.tone.${value}`),
                    }))}
                    value={values.tone}
                    onChange={(tone) => set('tone', tone)}
                />

                <FormNote>
                    <HiOutlineSparkles className="mr-1.5 inline text-[14px] text-accent" />
                    {t('campaign.factsHint')}
                </FormNote>
            </div>
        </FormModal>
    )
}

export default CampaignForm
