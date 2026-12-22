/** Real exports from Pokémon TCG Live, copied on 2026-12-22. Do not tidy them up. */

export const N_ZOROARK = `Pokémon: 11
4 N's Zorua JTG 97
1 N's Sigilyph JTG 64
1 Budew PRE 4
1 N's Reshiram JTG 116
1 Meowth ex POR 62
2 N's Darmanitan JTG 27
1 Pecharunt ex SFA 39
4 N's Zoroark ex JTG 98
1 Fezandipiti ex SFA 38
1 N's Zekrom ASC 155
2 N's Darumaka JTG 26

Trainer: 16
4 Buddy-Buddy Poffin TEF 144
4 Lillie's Determination MEG 119
2 Poké Pad POR 81
1 Air Balloon BLK 79
1 Janine's Secret Art SFA 59
2 Boss's Orders MEG 114
2 Night Stretcher SFA 61
3 Cyrano SSP 170
2 Ultra Ball MEG 131
2 Judge POR 76
1 Hero's Cape TEF 152
2 N's Castle JTG 152
4 N's PP Up JTG 153
1 Team Rocket's Petrel DRI 176
1 Dark Bell PBL 75
1 Binding Mochi SFA 55

Energy: 1
8 Basic {D} Energy MEE 7

Total Cards: 60`

export const UMBREON = `Pokémon: 11
1 Toxel PFL 67
2 Eevee 30C 118
2 Chi-Yu PBL 59
1 Eevee 30C 117
1 Zeraora MEP 103
2 Toxtricity PFL 103
2 Zeraora 30C 57
2 Toxel PFL 67
1 Emolga CRI 30
2 Umbreon ex 30C 92
1 Yveltal MEG 88

Trainer: 18
2 Iris's Fighting Spirit ASC 190
4 Lillie's Determination MEG 184
1 Air Balloon SSH 156
1 Air Balloon MEG 166
2 Buddy-Buddy Poffin MEG 167
2 Night Stretcher SFA 61
2 Switch PFL 123
1 Ultra Ball CRZ 146
1 Pokégear 3.0 BLK 84
1 Pokégear 3.0 SVI 186
1 Boss's Orders PAL 172
1 Boss's Orders ASC 256
2 Hilda WHT 171
1 Boss's Orders PAL 172
4 Poké Pad POR 113
1 Ultra Ball SVI 196
2 Ultra Ball ASC 264
1 Brock's Scouting JTG 146

Energy: 6
3 Basic {D} Energy SVE 15
2 Basic {L} Energy SVE 12
4 Basic {D} Energy MEE 15
1 Basic {D} Energy SVE 23
1 Basic {L} Energy MEE 4
2 Voltaic {L} Energy PBL 84

Total Cards: 60`

export const TOUCANNON = `Pokémon: 15
2 Toucannon PBL 94
1 Latias ex SSP 76
3 Pikipek PBL 66
3 Dudunsparce TEF 129
1 Tatsugiri TWM 131
1 Pikipek PBL 66
1 Pikachu ex ASC 277
2 Dunsparce JTG 120
2 Dunsparce JTG 120
3 Trumbeak PBL 67
2 Toucannon PBL 68
2 Fan Rotom ASC 250
1 Fezandipiti ex ASC 142
1 Pikachu ex SSP 219
1 Chien-Pao SSP 56

Trainer: 15
2 Buddy-Buddy Poffin PRE 101
2 Lillie's Determination MEG 169
2 Lillie's Determination MEG 119
1 Kieran PRE 113
2 Dawn PFL 129
1 Maximum Belt TEF 154
3 Rare Candy MEG 125
1 Area Zero Underdepths SCR 131
1 Boss's Orders ASC 256
3 Area Zero Underdepths SCR 174
1 Boss's Orders PAL 172
2 Buddy-Buddy Poffin PRE 101
4 Poké Pad POR 113
1 Sacred Ash POR 115
1 Brave Bangle WHT 80

Energy: 2
3 Spiky Energy JTG 159
4 Mist Energy TEF 161

Total Cards: 60`

/** With a promo, which Live writes as PR-SV instead of SVP. */
export const N_ZOROARK_PROMO = `Pokémon: 12
3 N's Zorua JTG 97
1 N's Sigilyph JTG 64
1 Budew PRE 4
1 N's Reshiram JTG 116
1 Meowth ex POR 62
2 N's Darmanitan JTG 27
1 Pecharunt ex SFA 39
4 N's Zoroark ex JTG 98
1 Fezandipiti ex SFA 38
1 N's Zekrom ASC 155
2 N's Darumaka JTG 26
1 N's Zorua PR-SV 189

Trainer: 16
4 Buddy-Buddy Poffin TEF 144
4 Lillie's Determination MEG 119
2 Poké Pad POR 81
1 Air Balloon BLK 79
1 Janine's Secret Art SFA 59
2 Boss's Orders MEG 114
3 Cyrano SSP 170
2 Night Stretcher SFA 61
2 Ultra Ball MEG 131
2 Judge POR 76
1 Hero's Cape TEF 152
2 N's Castle JTG 152
4 N's PP Up JTG 153
1 Team Rocket's Petrel DRI 176
1 Binding Mochi SFA 55
1 Dark Bell PBL 75

Energy: 1
8 Basic {D} Energy MEE 7

Total Cards: 60`

export const LIVE_DECKS = { N_ZOROARK, UMBREON, TOUCANNON, N_ZOROARK_PROMO }

/**
 * What the Limitless deck builder copied on 2026-12-22, after importing UMBREON as the app exports it.
 * It counts cards in the headings, writes Energy types as words and has no total.
 */
export const UMBREON_LIMITLESS = `Pokémon: 17
2 Chi-Yu PBL 59
1 Eevee 30C 117
2 Eevee 30C 118
1 Emolga CRI 30
3 Toxel PFL 67
2 Toxtricity PFL 103
2 Umbreon ex 30C 92
1 Yveltal MEG 88
2 Zeraora 30C 57
1 Zeraora MEP 103

Trainer: 30
2 Buddy-Buddy Poffin MEG 167
2 Night Stretcher SFA 61
4 Poké Pad POR 113
1 Pokégear 3.0 BLK 84
1 Pokégear 3.0 SVI 186
2 Switch PFL 123
1 Ultra Ball 30C 128
2 Ultra Ball ASC 264
1 Ultra Ball SVI 196
1 Boss's Orders ASC 256
2 Boss's Orders PAL 172
1 Brock's Scouting JTG 146
2 Hilda WHT 171
2 Iris's Fighting Spirit ASC 190
4 Lillie's Determination MEG 184
1 Air Balloon ASC 181
1 Air Balloon MEG 166

Energy: 13
4 Darkness Energy MEE 15
3 Darkness Energy SVE 15
1 Darkness Energy SVE 23
1 Lightning Energy MEE 4
2 Lightning Energy SVE 12
2 Voltaic Lightning Energy PBL 84`
