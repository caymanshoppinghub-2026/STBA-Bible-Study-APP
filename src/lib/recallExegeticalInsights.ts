/**
 * Shared types, curated SDA Bible Commentary lexicon, contextual fallback synthesizer,
 * and client cache helpers for Step 4 of Verbatim Recall (Exegetical Insights & Personal Commitment).
 */

export interface RecallTermInsight {
  term: string;
  source: string;
  definition: string;
  covenantRelation: string;
  theologicalTakeaway: string;
}

export interface RecallExegeticalInsightPayload {
  reference: string;
  insights: RecallTermInsight[];
  commitmentPrompt: string;
  generatedBy: "ai" | "curated";
}

interface CuratedTermEntry {
  source: string;
  definition: string;
  covenantRelation: string;
  theologicalTakeaway: string;
}

const normalizeTermKey = (raw: string): string =>
  String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();

const CURATED_SDA_TERM_LEXICON: Record<string, CuratedTermEntry> = {
  labour: {
    source: "SDA Bible Commentary, Vol. 1 (Gen. 2:15; Ex. 20:9)",
    definition:
      "From Hebrew abad / avod ('to work, cultivate, serve faithfully'), depicting honest daily vocation as an act of worshipful service ordained by God before the Fall.",
    covenantRelation:
      "Establishes God's divine economy of time—commanding six days of faithful stewardship before entering sacred seventh-day rest, confirming Eden's creation mandate (Genesis 2:15; Exodus 20:9; Colossians 3:23).",
    theologicalTakeaway:
      "Faithful work and sacred rest belong together under God's covenant—honoring Him Monday through Friday prepares the heart to delight in His Sabbath."
  },
  labor: {
    source: "SDA Bible Commentary, Vol. 1 (Gen. 2:15; Ex. 20:9)",
    definition:
      "From Hebrew abad / avod ('to work, cultivate, serve faithfully'), depicting honest daily vocation as an act of worshipful service ordained by God before the Fall.",
    covenantRelation:
      "Establishes God's divine economy of time—commanding six days of faithful stewardship before entering sacred seventh-day rest, confirming Eden's creation mandate (Genesis 2:15; Exodus 20:9; Colossians 3:23).",
    theologicalTakeaway:
      "Faithful work and sacred rest belong together under God's covenant—honoring Him Monday through Friday prepares the heart to delight in His Sabbath."
  },
  seventh: {
    source: "SDA Bible Commentary, Vol. 1 (Gen. 2:2–3; Ex. 20:10–11)",
    definition:
      "From Hebrew shebi'i ('the seventh in ordered sequence'), designating the specific day God blessed, rested upon, and sanctified at the close of Creation week.",
    covenantRelation:
      "Anchors the covenant sign in literal Creation history rather than human tradition—proving the Creator alone holds sovereign authority to designate holy time (Genesis 2:2–3; Exodus 31:16–17; Hebrews 4:4).",
    theologicalTakeaway:
      "The seventh day is not interchangeable; keeping the exact day God sanctified is a weekly act of covenant loyalty to the Creator."
  },
  shalt: {
    source: "SDA Bible Commentary, Vol. 1 (Ex. 20:1–17; Deut. 5:12–15)",
    definition:
      "Expresses Hebrew imperfect covenant phrasing ('you shall / you will'), functioning simultaneously as a royal command and an enabling covenant promise.",
    covenantRelation:
      "In the Everlasting Covenant, God's 'thou shalt' is backed by His Spirit's power—transforming external duty into willing, heart-written obedience (Deuteronomy 30:6; Jeremiah 31:33; Philippians 2:13).",
    theologicalTakeaway:
      "Every 'thou shalt' from our covenant Father carries the promised grace of Christ to live it out with joy."
  },
  sabbath: {
    source: "SDA Bible Commentary, Vol. 1 (Gen. 2:2–3; Ex. 20:8–11)",
    definition:
      "From Hebrew shabbath ('to cease, rest, desist from labor'), denoting the sacred seventh-day memorial God blessed and set apart at Creation before sin entered the world.",
    covenantRelation:
      "God explicitly designates the seventh-day Sabbath as the perpetual sign ('oth) of His everlasting covenant (Ex. 31:13, 17; Ezek. 20:12, 20), binding Creator and redeemed people in loyal relationship.",
    theologicalTakeaway:
      "True Sabbath-keeping is not legalistic wage-earning—it is resting in Christ's finished work of both Creation and Redemption."
  },
  sanctify: {
    source: "SDA Bible Commentary, Vol. 1 (Ex. 20:8; Ezek. 20:12)",
    definition:
      "From Hebrew qadash ('to set apart as sacred, consecrate, make holy'), indicating divine dedication of time, space, or a believer's life exclusively to God's service.",
    covenantRelation:
      "Under the everlasting covenant, only God can sanctify (Ex. 31:13; Heb. 10:10); keeping holy what He has consecrated is the believer's faithful response to His indwelling covenant grace.",
    theologicalTakeaway:
      "Holiness begins with God's presence, not human effort—when we surrender what He has set apart, He transforms the heart from within."
  },
  sanctified: {
    source: "SDA Bible Commentary, Vol. 1 (Gen. 2:3; Ex. 31:13)",
    definition:
      "Hebrew qadash in the Piel stem ('declared and made holy'), signifying a decisive, permanent divine act of consecration for sacred communion.",
    covenantRelation:
      "Anchors the covenant promise that the same God who sanctified the seventh day at Eden sanctifies His covenant people through Christ's righteousness.",
    theologicalTakeaway:
      "What God Himself sets apart remains sacred across all ages—covenant loyalty honors His boundaries rather than redefining them."
  },
  commanded: {
    source: "SDA Bible Commentary, Vol. 1 & 7 (Deut. 5:12–15; John 14:15)",
    definition:
      "From Hebrew tsavah ('to appoint, charge, ordain with sovereign authority'), expressing the loving directive of a covenant King rather than an arbitrary decree.",
    covenantRelation:
      "In biblical suzerainty covenants, God's commands follow His saving acts ('I am the LORD thy God, which brought thee out...'), showing obedience is the grateful fruit of redemption.",
    theologicalTakeaway:
      "Every divine command is a covenant promise in disguise—whatever God commands, His Spirit empowers the trusting believer to fulfill."
  },
  commandments: {
    source: "SDA Bible Commentary, Vol. 7 (Rev. 14:12); Great Controversy, p. 582",
    definition:
      "Hebrew mitzvoth / Greek entolai — the ten immutable moral precepts reflecting God's unchangeable character of love (Rom. 13:10; 1 John 5:3).",
    covenantRelation:
      "In the New Covenant (Jer. 31:33; Heb. 8:10), God does not abolish His commandments; He writes them onto the believer's heart and mind through the Holy Spirit.",
    theologicalTakeaway:
      "Keeping God's commandments by the faith of Jesus is the unmistakable signature of authentic, end-time covenant love."
  },
  holy: {
    source: "SDA Bible Commentary, Vol. 1 (Lev. 11:44; Isa. 6:3)",
    definition:
      "Hebrew qadosh / Greek hagios ('set apart, morally pure, completely devoted to God'), describing God's transcendent purity and the character He imparts to His people.",
    covenantRelation:
      "Covenant communion requires holiness—not achieved by self-righteousness, but imparted through Christ's sanctuary ministry cleansing His people from sin.",
    theologicalTakeaway:
      "Holiness is wholeness in Christ: being set apart from the world's broken patterns so God's loving character shines clearly through us."
  },
  remember: {
    source: "SDA Bible Commentary, Vol. 1 (Ex. 20:8; Deut. 8:2)",
    definition:
      "Hebrew zakar ('to call to mind with active covenant faithfulness'), going far beyond mental recall to deliberate, loving action rooted in history.",
    covenantRelation:
      "Covenant memory protects God's people from apostasy by anchoring daily identity in God's past acts of Creation and deliverance.",
    theologicalTakeaway:
      "Forgetting what God has done breeds unbelief; actively remembering His faithfulness fuels steadfast obedience today."
  },
  rest: {
    source: "SDA Bible Commentary, Vol. 7 (Heb. 4:4–10; Matt. 11:28–29)",
    definition:
      "Hebrew nuach / shabbath and Greek sabbatismos ('cessation from anxious self-striving into peaceful trust in God').",
    covenantRelation:
      "Hebrews 4 links Eden's seventh-day rest directly to the New Covenant rest of salvation by faith—ceasing from our own works as God ceased from His.",
    theologicalTakeaway:
      "Entering God's rest means laying down self-reliance and letting Christ's finished atonement carry the weight of your salvation."
  },
  inspiration: {
    source: "SDA Bible Commentary, Vol. 7 (2 Tim. 3:16)",
    definition:
      "Greek theopneustos ('God-breathed'), affirming that Scripture originates in the living breath of the Holy Spirit guiding chosen human writers.",
    covenantRelation:
      "Scripture is the written covenant constitution of God's kingdom—our supreme, infallible authority (Sola Scriptura) above human tradition or culture.",
    theologicalTakeaway:
      "Because every word of Scripture is God-breathed, studying it is a living encounter with the voice of the Creator Himself."
  },
  profitable: {
    source: "SDA Bible Commentary, Vol. 7 (2 Tim. 3:16–17)",
    definition:
      "Greek ophelimos ('deeply useful, practically advantageous, equipping for every spiritual task').",
    covenantRelation:
      "God's covenant Word is never abstract theory; it actively trains, corrects, and equips covenant disciples for every good work.",
    theologicalTakeaway:
      "Scripture is designed for transformation, not mere information—its power is unlocked when applied directly to daily decisions."
  },
  doctrine: {
    source: "SDA Bible Commentary, Vol. 7 (2 Tim. 3:16; Titus 2:1)",
    definition:
      "Greek didaskalia ('authoritative biblical teaching, systematic instruction in revealed truth').",
    covenantRelation:
      "Sound biblical doctrine guards the purity of the everlasting gospel covenant against counterfeit gospels and end-time deception.",
    theologicalTakeaway:
      "Right belief shapes right living—clear biblical doctrine anchors the soul when cultural or emotional storms hit."
  },
  righteousness: {
    source: "SDA Bible Commentary, Vol. 6 & 7 (Rom. 3:21–26; 2 Tim. 3:16)",
    definition:
      "Hebrew tsedaqah / Greek dikaiosyne ('covenant right-standing and moral harmony with God's law, imputed and imparted through Christ').",
    covenantRelation:
      "Righteousness by faith is the beating heart of the everlasting covenant: Christ's spotless obedience credited to the penitent sinner and lived out by His Spirit.",
    theologicalTakeaway:
      "Righteousness is never a badge we earn—it is Christ's own faithful life received by trust and expressed in loving obedience."
  },
  saints: {
    source: "SDA Bible Commentary, Vol. 7 (Rev. 14:12; Dan. 7:27)",
    definition:
      "Greek hagioi ('the consecrated ones'), denoting all believers set apart by Christ's blood and loyal to His truth.",
    covenantRelation:
      "In Revelation 14:12, the end-time remnant saints embody covenant fidelity—holding both God's law and the living faith of Jesus through final testing.",
    theologicalTakeaway:
      "Biblical sainthood is not sinless perfection in isolation—it is daily, persevering covenant loyalty to Jesus under pressure."
  },
  faith: {
    source: "SDA Bible Commentary, Vol. 6 & 7 (Eph. 2:8; Rev. 14:12; Heb. 11:1)",
    definition:
      "Hebrew emunah / Greek pistis ('steadfast trust, covenant fidelity, and active reliance upon God's Word and character').",
    covenantRelation:
      "Faith is the sole hand that lays hold of the everlasting covenant—never a meritorious work, yet always working through love (Gal. 5:6).",
    theologicalTakeaway:
      "The faith of Jesus trusts the Father completely even when sight fails, empowering victorious endurance in every trial."
  },
  patience: {
    source: "SDA Bible Commentary, Vol. 7 (Rev. 14:12; James 1:3–4)",
    definition:
      "Greek hupomone ('steadfast, courageous endurance under heavy trial'—literally 'remaining under' without surrendering).",
    covenantRelation:
      "Covenant endurance reflects Christ's own steadfastness at Gethsemane and Calvary, sustaining God's remnant while awaiting His promised return.",
    theologicalTakeaway:
      "Biblical patience is not passive waiting—it is active, joyful faithfulness that refuses to abandon Christ under pressure."
  },
  sanctuary: {
    source: "SDA Bible Commentary, Vol. 4 & 7 (Dan. 8:14; Heb. 8:1–2)",
    definition:
      "Hebrew qodesh / miqdash ('the sacred dwelling place of God'), pointing from Israel's earthly shadow to the true heavenly sanctuary where Christ ministers.",
    covenantRelation:
      "The sanctuary blueprint unveils every phase of the everlasting covenant—sacrifice (courtyard), daily intercession (Holy Place), and final judgment/vindication (Most Holy Place).",
    theologicalTakeaway:
      "Christ's living ministry in the heavenly sanctuary assures every believer of daily forgiveness, transforming power, and final vindication."
  },
  cleansed: {
    source: "SDA Bible Commentary, Vol. 4 (Dan. 8:14); Patriarchs and Prophets, p. 358",
    definition:
      "Hebrew tsadaq ('justified, vindicated, restored to right standing'), pointing to the antitypical Day of Atonement cleansing begun in 1844.",
    covenantRelation:
      "Completes the covenant work of redemption by permanently blotting out confessed sins and vindicating God's justice and mercy before the watching universe.",
    theologicalTakeaway:
      "The cleansing of the sanctuary is good news for believers—our Advocate is also our Judge, working to clear His loyal people forever."
  },
  grace: {
    source: "SDA Bible Commentary, Vol. 6 (Eph. 2:8; Rom. 5:20)",
    definition:
      "Greek charis ('unmerited divine favor and empowering presence'), God's lavish love reaching sinners who could never rescue themselves.",
    covenantRelation:
      "Grace is the foundation of every biblical covenant—from Genesis 3:15 to the cross—both pardoning guilt and recreating the believer's heart.",
    theologicalTakeaway:
      "Grace never lowers God's standard; it supplies the divine power to joyfully live up to it."
  },
  saved: {
    source: "SDA Bible Commentary, Vol. 6 (Eph. 2:8; Titus 3:5)",
    definition:
      "Greek sozo (perfect passive participle: 'having been rescued and kept safe'), describing complete deliverance from sin's penalty, power, and eventual presence.",
    covenantRelation:
      "Salvation is a covenant restoration into God's family secured wholly by Christ's substitutionary death and resurrection.",
    theologicalTakeaway:
      "You do not work to become saved; you live faithfully because Christ has already rescued and claimed you as His own."
  },
  gift: {
    source: "SDA Bible Commentary, Vol. 6 (Eph. 2:8; Rom. 6:23)",
    definition:
      "Greek doron ('a completely free, unbought bestowal'), excluding every trace of human boasting or transactional religion.",
    covenantRelation:
      "Confirms that the New Covenant rests on God's generous initiative—He provides both the Lamb and the faith to receive Him.",
    theologicalTakeaway:
      "Salvation cannot be purchased or earned; humility receives God's matchless gift with grateful, surrendered devotion."
  },
  days: {
    source: "SDA Bible Commentary, Vol. 4 (Dan. 8:14; Num. 14:34; Ezek. 4:6)",
    definition:
      "Hebrew ereb boqer ('evening-morning' / prophetic days), interpreted via Scripture's historicist year-day principle as literal solar years.",
    covenantRelation:
      "Demonstrates God's sovereign covenant faithfulness across centuries of history—stretching from 457 B.C. to the Messiah's cross (A.D. 31) and the 1844 heavenly judgment.",
    theologicalTakeaway:
      "God's prophetic timeline proves history is never out of control; every covenant promise arrives right on Heaven's schedule."
  },
  thousand: {
    source: "SDA Bible Commentary, Vol. 4 (Dan. 8:14; Rev. 20:4)",
    definition:
      "Hebrew eleph / Greek chilioi, denoting sweeping prophetic spans ordained by the Sovereign Lord of history.",
    covenantRelation:
      "Shows that God's covenant plan spans millennia without faltering, carrying His people from earthly exile to eternal restoration.",
    theologicalTakeaway:
      "The God who governs centuries of prophecy can be trusted completely with the details of your life today."
  },
  priest: {
    source: "SDA Bible Commentary, Vol. 7 (Heb. 4:14–16; 8:1)",
    definition:
      "Greek archiereus ('High Priest'), the sole divine-human Mediator who bridges heaven and earth through His own spotless sacrifice.",
    covenantRelation:
      "Christ is the Mediator of the better, New Covenant (Heb. 8:6), replacing the temporary Levitical shadow with an eternal, unfailing intercession.",
    theologicalTakeaway:
      "Because Jesus is our sympathetic High Priest in heaven, you can approach God's throne boldly for mercy and timely help right now."
  },
  majesty: {
    source: "SDA Bible Commentary, Vol. 7 (Heb. 1:3; 8:1)",
    definition:
      "Greek megalosyne ('supreme sovereign grandeur'), a reverent Hebrew-style title for the eternal Father enthroned in heaven.",
    covenantRelation:
      "Christ's seat at the right hand of the Majesty confirms the Father's full endorsement of the covenant atonement won at Calvary.",
    theologicalTakeaway:
      "The highest authority in the universe stands completely behind your forgiveness and restoration in Christ."
  },
  tabernacle: {
    source: "SDA Bible Commentary, Vol. 7 (Heb. 8:2; Rev. 11:19)",
    definition:
      "Greek skene ('dwelling tent, sanctuary'), pointing to the literal heavenly sanctuary pitched by the Lord Himself rather than human hands.",
    covenantRelation:
      "Reveals that God's ultimate covenant desire—from Eden to the New Jerusalem—is to dwell personally with His redeemed people (Rev. 21:3).",
    theologicalTakeaway:
      "God is not distant; through Christ's heavenly tabernacle ministry, heaven's throne room is actively open to your prayers."
  },
  covenant: {
    source: "SDA Bible Commentary, Vol. 1 & 7 (Gen. 17:7; Heb. 13:20)",
    definition:
      "Hebrew berith / Greek diatheke ('a solemn, blood-ratified relational pledge'), God's binding promise to save, adopt, and transform His people.",
    covenantRelation:
      "Unites all of Scripture under one Everlasting Covenant of grace—rooted in Christ's blood, sealed by the Spirit, and expressed in heart-written obedience.",
    theologicalTakeaway:
      "God's covenant rests on His unbreakable character—not your fluctuating feelings—giving you unshakable security in Christ."
  },
  love: {
    source: "SDA Bible Commentary, Vol. 5 & 7 (John 3:16; 1 John 4:8)",
    definition:
      "Hebrew chesed ('steadfast covenant loyal-love') / Greek agape ('self-sacrificing, principled love that seeks the highest good of another').",
    covenantRelation:
      "Love is both the motive behind God's redemptive covenant and the fulfilling of His moral law (Rom. 13:10) in the believer's daily walk.",
    theologicalTakeaway:
      "God's love is proven at the cross, not measured by easy circumstances—receiving it frees you to love others selflessly."
  },
  truth: {
    source: "SDA Bible Commentary, Vol. 5 (John 14:6; 17:17)",
    definition:
      "Hebrew emeth ('firmness, reliability, faithfulness') / Greek aletheia ('divine reality unveiled in Christ and Scripture').",
    covenantRelation:
      "Truth is inseparable from God's covenant character; His Word sanctifies believers and exposes every deception in the Great Controversy.",
    theologicalTakeaway:
      "Truth is ultimately a Person—walking in Scripture's truth means walking in living fellowship with Jesus Himself."
  },
  law: {
    source: "SDA Bible Commentary, Vol. 1 & 6 (Ps. 19:7; Rom. 7:12)",
    definition:
      "Hebrew torah ('loving parental instruction, direction, covenant teaching'), expressing God's design for human flourishing and justice.",
    covenantRelation:
      "In the New Covenant, God's law is never a ladder to climb to heaven—it is the gracious standard of freedom inscribed on the forgiven heart.",
    theologicalTakeaway:
      "God's law is a hedge of love protecting your peace and freedom, never a chain restricting your joy."
  },
  seal: {
    source: "SDA Bible Commentary, Vol. 7 (Rev. 7:2–3; Eph. 4:30)",
    definition:
      "Greek sphragis ('an authenticating mark of royal ownership, authority, and permanent settling into truth').",
    covenantRelation:
      "Combines the inward work of the Holy Spirit (character settled into Christ) with the outward covenant sign of the Creator's seventh-day Sabbath.",
    theologicalTakeaway:
      "Being sealed by God begins today through daily surrender to the Holy Spirit—not merely in a future crisis."
  },
  spirit: {
    source: "SDA Bible Commentary, Vol. 5 & 6 (John 16:13; Rom. 8:9–14)",
    definition:
      "Hebrew ruach / Greek pneuma ('breath, wind, divine Presence'), the Third Person of the Godhead who convicts, regenerates, and guides into all truth.",
    covenantRelation:
      "The Holy Spirit is the active Executor of the New Covenant—applying Christ's merits and writing God's law upon responsive hearts.",
    theologicalTakeaway:
      "Christian victory is never willpower alone; it is daily dependence on the indwelling Holy Spirit."
  },
  promise: {
    source: "SDA Bible Commentary, Vol. 6 (2 Cor. 1:20; 2 Pet. 1:4)",
    definition:
      "Greek epangelia ('a sovereign pledge backed by God's own unchanging word and creative power').",
    covenantRelation:
      "Every covenant promise finds its 'Yes and Amen' in Jesus Christ, empowering believers to partake of the divine nature.",
    theologicalTakeaway:
      "Claiming a biblical promise in prayer turns Scripture from ink on a page into living spiritual strength."
  },
  judgment: {
    source: "SDA Bible Commentary, Vol. 4 & 7 (Dan. 7:22; Rev. 14:7)",
    definition:
      "Hebrew mishpat / Greek krisis ('just discernment and covenant vindication'), God's transparent review that exposes evil and clears His faithful people.",
    covenantRelation:
      "In Daniel 7:22, judgment is 'given in favor of the saints'—the final covenant act vindicating God's love and Christ's atonement before all creation.",
    theologicalTakeaway:
      "Because Christ covers every surrendered believer, the hour of God's judgment is a message of hope and deliverance, not terror."
  },
  worship: {
    source: "SDA Bible Commentary, Vol. 7 (Rev. 14:7; John 4:24)",
    definition:
      "Hebrew shachah / Greek proskyneo ('reverent bowing of heart and life in wholehearted allegiance to the Creator alone').",
    covenantRelation:
      "True worship lies at the center of the Great Controversy and the First Angel's Message—calling humanity back to covenant loyalty to the Creator.",
    theologicalTakeaway:
      "Worship is far more than a weekly service; it is orienting every choice, priority, and loyalty around the Creator."
  },
  blood: {
    source: "SDA Bible Commentary, Vol. 1 & 7 (Lev. 17:11; Heb. 9:22)",
    definition:
      "Hebrew dam / Greek haima ('poured-out life offered in substitutionary atonement'), symbolizing Christ's infinitely costly self-sacrifice.",
    covenantRelation:
      "Ratifies the Everlasting Covenant (Heb. 13:20), cleansing both the believer's guilty conscience and the heavenly sanctuary records.",
    theologicalTakeaway:
      "Your worth is permanently settled by the blood of Christ—nothing you face today is beyond His redeeming reach."
  },
  heart: {
    source: "SDA Bible Commentary, Vol. 3 & 4 (Prov. 4:23; Jer. 31:33)",
    definition:
      "Hebrew leb / Greek kardia ('the seat of intellect, will, affections, and moral choice'—the true command center of a person).",
    covenantRelation:
      "God's New Covenant targets the heart directly (Ezek. 36:26), replacing cold, external compliance with a willing, Spirit-renewed allegiance.",
    theologicalTakeaway:
      "Memorizing Scripture secures truth inside the heart—reshaping your desires, thoughts, and instincts before temptation arrives."
  },
  word: {
    source: "SDA Bible Commentary, Vol. 3 & 5 (Ps. 119:105; John 1:1)",
    definition:
      "Hebrew dabar / Greek logos ('creative, living utterance'), signifying both the written Scriptures and Jesus Christ, the incarnate Word.",
    covenantRelation:
      "The same creative Word that spoke worlds into existence recreates the believer's soul under the covenant of grace.",
    theologicalTakeaway:
      "Hiding God's Word in your memory equips you with the exact creative power Christ used to overcome every temptation."
  },
  hope: {
    source: "SDA Bible Commentary, Vol. 7 (Titus 2:13; Heb. 6:19)",
    definition:
      "Greek elpis ('confident, anchored expectation grounded in God's proven faithfulness'—never wishful guessing).",
    covenantRelation:
      "Our covenant hope enters 'within the veil' where Jesus ministers today and looks forward with certainty to His literal Second Coming.",
    theologicalTakeaway:
      "Biblical hope anchors your emotions in Christ's sure return, giving courage when present circumstances feel uncertain."
  },
  peace: {
    source: "SDA Bible Commentary, Vol. 5 & 6 (John 14:27; Rom. 5:1)",
    definition:
      "Hebrew shalom / Greek eirene ('wholeness, harmony, reconciliation with God that endures regardless of outer storms').",
    covenantRelation:
      "Justification by faith establishes lasting covenant peace with God through our Lord Jesus Christ.",
    theologicalTakeaway:
      "Christ's peace is not the absence of trouble—it is the steady presence of a faithful Savior ruling your inner life."
  },
  trust: {
    source: "SDA Bible Commentary, Vol. 3 (Prov. 3:5–6; Isa. 26:3)",
    definition:
      "Hebrew batach ('to lean one's full weight securely upon someone completely trustworthy').",
    covenantRelation:
      "Covenant trust surrenders self-manufactured security and rests wholly in God's wisdom, timing, and promises.",
    theologicalTakeaway:
      "Peace deepens in direct proportion to how fully you transfer control from anxious self-effort into God's faithful hands."
  },
  eternal: {
    source: "SDA Bible Commentary, Vol. 5 (John 3:16; 17:3)",
    definition:
      "Greek aionios ('belonging to the age to come—endless in duration and rich in divine quality of communion with God').",
    covenantRelation:
      "Eternal life is not merely future survival; it is the covenant gift of knowing God and Jesus Christ starting right now (John 17:3).",
    theologicalTakeaway:
      "Eternity reshapes today's choices—investing in God's kingdom yields fruit that outlasts every earthly season."
  },
  remnant: {
    source: "SDA Bible Commentary, Vol. 7 (Rev. 12:17; Rom. 11:5)",
    definition:
      "Greek loipoi ('the faithful surviving remainder'), God's loyal end-time people who keep His commandments and hold the testimony of Jesus.",
    covenantRelation:
      "Preserves the unbroken thread of God's everlasting covenant across history, proclaiming the Three Angels' Messages to every nation.",
    theologicalTakeaway:
      "Being part of God's remnant is a humble call to faithful mission and Christlike love—never spiritual pride."
  }
};

function extractClauseContainingTerm(verseText: string, term: string): string {
  const cleanText = String(verseText || "").replace(/\s+/g, " ").trim();
  if (!cleanText) return "";
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const segments = cleanText.split(/[;:.!?]+/).map((s) => s.trim()).filter(Boolean);
  const matching = segments.find((seg) => new RegExp(`\\b${escaped}\\b`, "i").test(seg));
  if (matching) return matching;
  return cleanText.length > 140 ? `${cleanText.slice(0, 137)}...` : cleanText;
}

export function buildFallbackTermInsight(
  term: string,
  reference: string,
  verseText: string
): RecallTermInsight {
  const key = normalizeTermKey(term);
  const curated =
    CURATED_SDA_TERM_LEXICON[key] ||
    (key.endsWith("s") ? CURATED_SDA_TERM_LEXICON[key.slice(0, -1)] : undefined) ||
    (key.endsWith("ed") ? CURATED_SDA_TERM_LEXICON[key.slice(0, -2)] : undefined) ||
    (key.endsWith("ing") ? CURATED_SDA_TERM_LEXICON[key.slice(0, -3)] : undefined);

  if (curated) {
    return {
      term,
      source: curated.source,
      definition: curated.definition,
      covenantRelation: curated.covenantRelation,
      theologicalTakeaway: curated.theologicalTakeaway
    };
  }

  const clause = extractClauseContainingTerm(verseText, term);
  const refLabel = reference || "this passage";
  return {
    term,
    source: `SDA Exegetical Synthesis (${refLabel})`,
    definition: clause
      ? `In ${refLabel} ("${clause}"), the term "${term}" carries decisive weight in the author's intended message, grounding the plain historical-grammatical meaning of the verse.`
      : `In ${refLabel}, "${term}" functions as a pivotal biblical term expressing God's revealed will and character in context.`,
    covenantRelation: `Within the broader sweep of God's everlasting covenant, "${term}" in ${refLabel} highlights how God's faithful initiative calls His people into wholehearted trust, obedience, and alignment with His kingdom (Jeremiah 31:33; Hebrews 8:10; 13:20).`,
    theologicalTakeaway: `Anchor "${term}" in your heart as a living reminder from ${refLabel} that God's revealed Word transforms conviction into faithful daily practice.`
  };
}

export function buildFallbackInsightsPayload(
  reference: string,
  verseText: string,
  keywords: string[]
): RecallExegeticalInsightPayload {
  const cleanKeywords = (keywords || []).map((k) => String(k || "").trim()).filter(Boolean);
  const insights = cleanKeywords.map((kw) => buildFallbackTermInsight(kw, reference, verseText));
  const termSummary =
    cleanKeywords.length >= 2
      ? `"${cleanKeywords[0]}" and "${cleanKeywords[1]}"`
      : cleanKeywords[0]
        ? `"${cleanKeywords[0]}"`
        : "these exegetical truths";

  return {
    reference,
    insights,
    commitmentPrompt: `Based on what ${reference} reveals through ${termSummary}, what specific personal commitment is God inviting you to make in your daily walk this week?`,
    generatedBy: "curated"
  };
}

const INSIGHTS_CACHE_PREFIX = "stba_recall_step4_insights_v2_";

function getInsightsCacheKey(reference: string, keywords: string[]): string {
  const refSlug = String(reference || "unknown").toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const kwSlug = (keywords || [])
    .map((k) => normalizeTermKey(k))
    .filter(Boolean)
    .join("-");
  return `${INSIGHTS_CACHE_PREFIX}${refSlug}__${kwSlug}`;
}

export function loadCachedRecallInsights(
  reference: string,
  keywords: string[]
): RecallExegeticalInsightPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getInsightsCacheKey(reference, keywords));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RecallExegeticalInsightPayload;
    if (
      parsed &&
      Array.isArray(parsed.insights) &&
      parsed.insights.length === keywords.length &&
      parsed.insights.every((item) => item?.definition && item?.covenantRelation && item?.theologicalTakeaway)
    ) {
      return parsed;
    }
  } catch {}
  return null;
}

export function saveCachedRecallInsights(
  reference: string,
  keywords: string[],
  payload: RecallExegeticalInsightPayload
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getInsightsCacheKey(reference, keywords), JSON.stringify(payload));
  } catch {}
}
