import React, { useMemo } from 'react'

// ============= Login page-er dan pasher chhobi =========
//
// Stock photo na niye SVG-i eNkechi — tinta karone:
//   1. Kono network request nai, kono licence-er jhamela nai, bundle-e ~2kb
//   2. Rong gulo amader token theke ashe, tai app-er sathe hubohu mele
//   3. Chhobi-ta ei product-er ASOL jinis dekhay
//
// Ki dekhachhe: raat-er bhoban. **Jala janala = bhaRa deoa unit, ondhokar
// janala = khali.** Ei ERP-er sob cheye boro shonkha-i holo dokhol-har, tai
// login page-eii seta chokhe pore.
//
// ⚠️ Skyline-ta panel-er NICHER banD e thake, puro panel jure noy. Prothome
// puro ta bhorechilam ar `slice` diyechilam — tate lomba panel e chhobi eto
// boro hoye gelo je janala gulo janala-i mone holo na, ar lekha-ta byasto
// jaigha-y bose pora jachhilo na. Upore poriskar akash = lekha-r jaigha.
const BUILDINGS = [
    // [x, width, height, floors, columns, occupancy]
    { x: 6, w: 62, h: 128, floors: 7, cols: 3, occupancy: 0.85 },
    { x: 74, w: 78, h: 196, floors: 10, cols: 4, occupancy: 0.55 },
    { x: 158, w: 56, h: 104, floors: 6, cols: 3, occupancy: 0.9 },
    { x: 220, w: 84, h: 164, floors: 9, cols: 4, occupancy: 0.3 },
    { x: 310, w: 66, h: 220, floors: 12, cols: 3, occupancy: 0.7 },
    { x: 382, w: 72, h: 146, floors: 8, cols: 3, occupancy: 0.6 },
    { x: 460, w: 54, h: 96, floors: 5, cols: 2, occupancy: 0.8 },
]

const WIDTH = 520
const HEIGHT = 240
const BASE_Y = 236

// ====== Choto deterministic PRNG. Math.random() dile protita render e
// alada janala jwolto — chhobi ta osthir dekhato.
const seeded = (seed) => {
    let value = seed
    return () => {
        value = (value * 1103515245 + 12345) % 2147483648
        return value / 2147483648
    }
}

const SkylinePanel = () => {
    const windows = useMemo(() => {
        const random = seeded(11)
        const cells = []

        BUILDINGS.forEach((building, index) => {
            const floorHeight = building.h / building.floors
            const padX = 8
            const gap = 5
            const cellW = (building.w - padX * 2 - gap * (building.cols - 1)) / building.cols
            const cellH = Math.min(floorHeight * 0.42, 6)

            for (let floor = 0; floor < building.floors; floor += 1) {
                for (let col = 0; col < building.cols; col += 1) {
                    cells.push({
                        key: `${index}-${floor}-${col}`,
                        x: building.x + padX + col * (cellW + gap),
                        y: BASE_Y - building.h + floor * floorHeight + floorHeight * 0.3,
                        w: cellW,
                        h: cellH,
                        lit: random() < building.occupancy,
                    })
                }
            }
        })

        return cells
    }, [])

    return (
        <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="xMidYMax meet"
            className="absolute inset-x-0 bottom-0 w-full"
            aria-hidden="true"
        >
            <defs>
                {/* ====== Nicher dike halka lime abha — sohor-er alo. Brand-er
                         chhoNya, kintu eto halka je lekha-r kono khoti kore na. */}
                <radialGradient id="cityGlow" cx="50%" cy="100%" r="65%">
                    <stop offset="0%" stopColor="#c9f231" stopOpacity="0.13" />
                    <stop offset="100%" stopColor="#c9f231" stopOpacity="0" />
                </radialGradient>
            </defs>

            <rect width={WIDTH} height={HEIGHT} fill="url(#cityGlow)" />

            {BUILDINGS.map((building, index) => (
                <rect
                    key={index}
                    x={building.x}
                    y={BASE_Y - building.h}
                    width={building.w}
                    height={building.h}
                    rx="2"
                    fill="#080a0d"
                    fillOpacity="0.9"
                />
            ))}

            {/* ====== Janala. Jwolche = bhaRa deoa, nibhe ache = khali. */}
            {windows.map((cell) => (
                <rect
                    key={cell.key}
                    x={cell.x}
                    y={cell.y}
                    width={cell.w}
                    height={cell.h}
                    rx="0.8"
                    fill={cell.lit ? '#c9f231' : '#ffffff'}
                    fillOpacity={cell.lit ? 0.72 : 0.05}
                />
            ))}

            {/* ====== Mati — bhoban gulo bhese ache mone na hoy */}
            <rect x="0" y={BASE_Y} width={WIDTH} height="4" fill="#c9f231" fillOpacity="0.22" />
        </svg>
    )
}

export default SkylinePanel
