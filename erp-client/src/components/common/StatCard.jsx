import React from 'react'
import CountUp from 'react-countup'
import { HiArrowUpRight, HiArrowDownRight, HiMinus } from 'react-icons/hi2'
import { useT } from '../../lib/useT'

// ============= Stat tile =========
// Hero number, chart noy.
//
// ⚠️ Count-up icche kore chhoto (1.1s) ar sudhu prothom paint e chole.
// Je shonkha porar somoy-o tik tik kore, seta na thaka-i bhalo.
//
// Protita tile e rongin icon box rakhi nai — char ta tile pashapashi thakle
// char ta rong chokh tene nito, ar ASHOL jinis (shonkha) niche chapa poRto.
// Rong sudhu delta te, karon oitai ekmatro jaiga jekhane rong-er ORTHO ache.
const StatCard = ({
    label,
    value,
    amount,
    prefix = '',
    suffix = '',
    decimals = 0,
    sub,
    trend,
    loading,
    tone,
}) => {
    const { t, num } = useT()
    const dir = trend?.direction
    const TrendIcon = dir === 'up' ? HiArrowUpRight : dir === 'down' ? HiArrowDownRight : HiMinus

    // ====== Kome jaoa mane-i kharap noy — ay komle kharap, khoroch komle bhalo.
    // Kon dik ta bhalo, seta caller bole dey.
    const goodDir = trend?.goodDirection || 'up'
    const trendTone =
        !dir || dir === 'flat'
            ? 'text-ink-faint'
            : dir === goodDir
              ? 'text-money'
              : 'text-alert'

    const valueTone = tone === 'alert' ? 'text-alert' : tone === 'money' ? 'text-money' : 'text-ink'

    return (
        <div className="card p-4 sm:p-[18px]">
            <p className="text-[12.5px] font-semibold text-ink-soft">{label}</p>

            {loading ? (
                <span className="skeleton mt-3 block h-9 w-28" />
            ) : (
                <p
                    className={`num mt-2.5 text-[28px] sm:text-[30px] leading-none font-extrabold tracking-[-0.02em] ${valueTone}`}
                >
                    {amount !== undefined && Number.isFinite(Number(amount)) ? (
                        <CountUp
                            end={Number(amount)}
                            duration={1.1}
                            decimals={decimals}
                            preserveValue
                            // ====== CountUp-er nijer separator English onko ar western
                            // grouping dey — tate Bangla mode e ek-i page e "৳54,000"
                            // ar "৳৯৬,০০০" pashapashi bose. Tai amader num() diye-i
                            // format korai: lakh grouping + Bangla onko, sob jaigha-y ek.
                            formattingFn={(value) =>
                                `${prefix}${num(value, { maximumFractionDigits: decimals })}${suffix}`
                            }
                        />
                    ) : (
                        value
                    )}
                </p>
            )}

            {(sub || trend) && (
                <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                    {trend && (
                        <span className={`inline-flex items-center gap-1 text-[12px] font-bold ${trendTone}`}>
                            <TrendIcon className="text-[13px]" />
                            {trend.label}
                        </span>
                    )}
                    {sub && <span className="text-[12px] text-ink-faint">{sub}</span>}
                </div>
            )}
        </div>
    )
}

export default StatCard
