/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Brain,
  CheckCircle2,
  HelpCircle,
  Sparkles,
  BookOpen,
  Send,
  ArrowRight,
  ShieldCheck,
  RotateCcw,
  Check,
  X,
  Feather,
  Flame,
  AlertCircle
} from "lucide-react";
import { RecallQueueItem } from "../../utils/recallScheduler";
import { playCorrectAnswerSound, playHooraySound } from "../../utils/audioFeedback";
import { useApp } from "../../context/AppContext";

interface MiniQuizComponentProps {
  verse: RecallQueueItem;
  sabbathMode?: boolean;
  activeStep?: 1 | 2 | 3;
  onStepChange?: (step: 1 | 2 | 3) => void;
  onComplete: (score: number, answers: Record<string, any>, reflection: string) => void;
  onOpenFullRecall: () => void;
}

export interface ContextQuestionData {
  question: string;
  options: Array<{ text: string; isCorrect: boolean; explanation: string }>;
}

export interface ReflectionAnchorData {
  prompt: string;
  quickAnchors: string[];
}

/**
 * Returns 3 rich exegesis context questions and reflection data for any memory verse
 */
export function getVerseQuizData(verse: RecallQueueItem): {
  contextQuestions: ContextQuestionData[];
  reflectionQ: ReflectionAnchorData;
} {
  const ref = verse.reference.toLowerCase();

  // 1a. 2 Timothy 3:16 specifically
  if (ref.includes("2 timothy 3:16") && !ref.includes("17")) {
    return {
      contextQuestions: [
        {
          question: "What is the primary biblical foundation and claim of 2 Timothy 3:16?",
          options: [
            {
              text: "All Scripture is God-breathed (Theopneustos), possessing divine authority for doctrine, reproof, correction, and training in righteousness.",
              isCorrect: true,
              explanation: "Sola Scriptura: God breathed His Word, establishing it as the supreme and trustworthy standard of truth."
            },
            {
              text: "Only the New Testament gospel epistles were inspired by God; Old Testament books were mere cultural records.",
              isCorrect: false,
              explanation: "Paul affirmed that 'ALL scripture' is given by inspiration of God, encompassing the entire prophetic canon."
            },
            {
              text: "Scripture is subordinate to human philosophical speculation and ecclesiastical oral tradition.",
              isCorrect: false,
              explanation: "Scripture is the supreme divine standard that judges all human traditions, not vice versa."
            }
          ]
        },
        {
          question: "According to 2 Timothy 3:16, what fourfold ministry is God-breathed Scripture profitable for?",
          options: [
            {
              text: "For doctrine, for reproof, for correction, and for instruction in righteousness.",
              isCorrect: true,
              explanation: "2 Timothy 3:16 explicitly lists doctrine, reproof, correction, and instruction in righteousness as the fourfold profit of inspired Scripture."
            },
            {
              text: "To provide hidden mystic codes accessible only to an elite philosophical priesthood.",
              isCorrect: false,
              explanation: "The Bible was given clearly so that every sincere believer can learn doctrine and grow in righteousness."
            },
            {
              text: "To exempt believers from personal study once human traditions have been established.",
              isCorrect: false,
              explanation: "God's Word personally instructs, reproves, and corrects every believer in righteousness."
            }
          ]
        },
        {
          question: "How does 2 Timothy 3:16 relate to the historic Adventist hermeneutic?",
          options: [
            {
              text: "It establishes the principle that Scripture interprets Scripture, uniting prophetic harmony across both Testaments.",
              isCorrect: true,
              explanation: "Because the same Holy Spirit inspired all biblical authors, the Bible forms one harmonious divine revelation."
            },
            {
              text: "It suggests Bible teachings should be revised to conform to secular popular opinion.",
              isCorrect: false,
              explanation: "Adventist belief holds that God's eternal Word remains immutable despite cultural shifts."
            },
            {
              text: "It restricts doctrinal understanding exclusively to Old Covenant ceremonial rituals.",
              isCorrect: false,
              explanation: "Scripture reveals God's eternal moral law and the everlasting gospel of Jesus Christ."
            }
          ]
        }
      ],
      reflectionQ: {
        prompt: "How does the divine inspiration of 2 Timothy 3:16 ground your personal discipleship today?",
        quickAnchors: [
          "Anchors my faith in timeless divine truth over shifting cultural opinions",
          "Welcomes Scripture's loving reproof, correction, and instruction in righteousness",
          "Equips me with love and patience to share God's Word with seeking hearts"
        ]
      }
    };
  }

  // 1b. 2 Timothy 3:17 or 2 Timothy 3:16-17
  if (ref.includes("2 timothy 3:17") || ref.includes("2 timothy 3:16-17")) {
    return {
      contextQuestions: [
        {
          question: `What is the central spiritual goal declared in ${verse.reference}?`,
          options: [
            {
              text: "That the man of God may be perfect (complete), throughly furnished unto all good works.",
              isCorrect: true,
              explanation: "God's Word matures the believer's character and equips them completely for every good work."
            },
            {
              text: "To provide hidden mystic codes accessible only to an elite priesthood.",
              isCorrect: false,
              explanation: "The Bible was given clearly so that every sincere believer can be equipped for active ministry."
            },
            {
              text: "To exempt believers from practical service once doctrinal study is completed.",
              isCorrect: false,
              explanation: "Scriptural maturity always bears fruit in being 'throughly furnished unto all good works.'"
            }
          ]
        },
        {
          question: `What does "throughly furnished" signify in ${verse.reference}?`,
          options: [
            {
              text: "Being completely equipped and outfitted by God's Word for every duty of Christian life and service.",
              isCorrect: true,
              explanation: "The Greek root exartizo means to equip completely, leaving no spiritual lack for God's service."
            },
            {
              text: "Accumulating worldly wealth and secular prestige.",
              isCorrect: false,
              explanation: "Paul speaks of spiritual readiness and Christlike character for good works."
            },
            {
              text: "Relying on human self-righteousness apart from the Holy Scriptures.",
              isCorrect: false,
              explanation: "It is through the God-breathed Scriptures that the servant of God is thoroughly equipped."
            }
          ]
        },
        {
          question: `How does ${verse.reference} connect doctrinal truth with daily Christian living?`,
          options: [
            {
              text: "True biblical doctrine transforms character so the believer actively performs 'all good works' to God's glory.",
              isCorrect: true,
              explanation: "In biblical discipleship, sound doctrine and practical good works are inseparable."
            },
            {
              text: "It separates intellectual belief from practical compassion and obedience.",
              isCorrect: false,
              explanation: "Scripture equips the whole person for active, loving service."
            },
            {
              text: "It teaches that good works earn salvation apart from faith in Christ.",
              isCorrect: false,
              explanation: "Good works are the fruit of being equipped by God's grace and Word, never a replacement for Christ's merit."
            }
          ]
        }
      ],
      reflectionQ: {
        prompt: `How does ${verse.reference} call you to be thoroughly equipped for good works today?`,
        quickAnchors: [
          "Equips my life through daily Scripture study for practical Christian service",
          "Surrenders my habits to God so I may grow into spiritual maturity",
          "Inspires me to put biblical truth into loving action for others"
        ]
      }
    };
  }

  // 2. Revelation 14:12
  if (ref.includes("revelation 14:12") || ref.includes("rev 14:12")) {
    return {
      contextQuestions: [
        {
          question: "What is the historical and prophetic setting of Revelation 14:12?",
          options: [
            {
              text: "The climactic seal of the Three Angels' Messages, identifying God's end-time remnant amidst the final crisis.",
              isCorrect: true,
              explanation: "Revelation 14:12 presents the decisive character profile of God's faithful people before the Second Coming."
            },
            {
              text: "A ceremonial description of ancient Levitical feast days during King Solomon's temple dedication.",
              isCorrect: false,
              explanation: "Revelation 14 is an end-time apocalyptic prophecy warning all nations of the final judgment and gospel."
            },
            {
              text: "A prophecy predicting that the Ten Commandments would be discarded in the last days.",
              isCorrect: false,
              explanation: "The passage affirms those who 'keep the commandments of God' through the faith of Jesus."
            }
          ]
        },
        {
          question: "What does 'the patience of the saints' signify in Revelation 14:12?",
          options: [
            {
              text: "Patient endurance (hupomone) and steadfast fidelity to God while facing global deception and persecution.",
              isCorrect: true,
              explanation: "Hupomone represents victorious, persevering loyalty to God under severe spiritual trial."
            },
            {
              text: "Passive inaction while ignoring the urgent call to preach the everlasting gospel.",
              isCorrect: false,
              explanation: "True biblical patience is active, holy perseverance in witness and obedience."
            },
            {
              text: "Waiting for earthly political treaties to guarantee religious freedom.",
              isCorrect: false,
              explanation: "The saints look beyond earthly systems to Jesus Christ, their High Priest and King."
            }
          ]
        },
        {
          question: "How are 'the commandments of God' and 'the faith of Jesus' connected in Adventist theology?",
          options: [
            {
              text: "Obedience to God's moral law (including the Seventh-day Sabbath) is the natural fruit of trusting Jesus as Savior and Lord.",
              isCorrect: true,
              explanation: "Faith does not abolish the law; true faith in Christ establishes the law in our hearts (Romans 3:31)."
            },
            {
              text: "Commandment keeping is a legalistic checklist that replaces the need for Christ's grace.",
              isCorrect: false,
              explanation: "Scripture teaches we are saved purely by grace through faith, which produces loving obedience."
            },
            {
              text: "The faith of Jesus eliminates the Ten Commandments for New Testament believers.",
              isCorrect: false,
              explanation: "Jesus affirmed: 'If ye love me, keep my commandments' (John 14:15)."
            }
          ]
        }
      ],
      reflectionQ: {
        prompt: "How does living 'the faith of Jesus' empower your obedience and courage during spiritual battles?",
        quickAnchors: [
          "Gives victorious faith to uphold God's commandments through Christ's strength",
          "Fosters unwavering patience and gentleness when facing worldly pressure",
          "Ignites compassionate zeal to proclaim the Three Angels' warning of love"
        ]
      }
    };
  }

  // 3. Daniel 8:14
  if (ref.includes("daniel 8:14") || ref.includes("dan 8:14")) {
    return {
      contextQuestions: [
        {
          question: "What prophetic milestone is designated by the 2,300 prophetic days in Daniel 8:14?",
          options: [
            {
              text: "The cleansing of the heavenly sanctuary and the beginning of the pre-advent Investigative Judgment in 1844.",
              isCorrect: true,
              explanation: "Applying the biblical day-year principle (Num 14:34, Ezek 4:6), 2,300 prophetic years extend from 457 BC to 1844 AD."
            },
            {
              text: "A localized six-year skirmish between Antiochus Epiphanes and the Maccabean priests.",
              isCorrect: false,
              explanation: "Historicist SDA exegesis demonstrates that the 2,300 days culminate in the heavenly sanctuary's cosmic antitypical Day of Atonement."
            },
            {
              text: "A promise that the earthly Jerusalem temple would never be overthrown by imperial Rome.",
              isCorrect: false,
              explanation: "The earthly temple fell in 70 AD; Daniel 8:14 points to Christ's ministry in the true heavenly tabernacle (Heb 8:1-2)."
            }
          ]
        },
        {
          question: "What is the sanctuary that is 'cleansed' according to the Epistle to the Hebrews?",
          options: [
            {
              text: "The heavenly sanctuary where Jesus Christ ministers as our High Priest with His own blood (Hebrews 9:23-24).",
              isCorrect: true,
              explanation: "Christ entered the Most Holy Place to cleanse the heavenly sanctuary and vindicate God's righteous character."
            },
            {
              text: "A rebuilt third physical temple in modern earthly Jerusalem.",
              isCorrect: false,
              explanation: "The New Testament locates the true tabernacle in heaven, pitched by the Lord and not by man."
            },
            {
              text: "The secular political capitals of the Western empires.",
              isCorrect: false,
              explanation: "The sanctuary is the dwelling place of God's holy presence and judicial throne."
            }
          ]
        },
        {
          question: "What practical hope does the Investigative Judgment bring to the believer?",
          options: [
            {
              text: "Assurance that Christ our Advocate vindicates all who have committed their lives to Him and trusted His righteousness.",
              isCorrect: true,
              explanation: "The judgment is 'in favor of the saints of the Most High' (Daniel 7:22), guaranteeing eternal redemption in Christ."
            },
            {
              text: "Fear that God is searching for reasons to condemn sincere believers.",
              isCorrect: false,
              explanation: "There is therefore now no condemnation to them which are in Christ Jesus (Romans 8:1)."
            },
            {
              text: "An excuse to delay repentance until the Second Coming occurs.",
              isCorrect: false,
              explanation: "Today is the day of salvation; we are invited to daily surrender to Christ's sanctifying grace."
            }
          ]
        }
      ],
      reflectionQ: {
        prompt: "How does Christ's high-priestly advocacy in heaven inspire peace and daily surrender in your heart?",
        quickAnchors: [
          "Assures me of Christ's all-sufficient righteous advocacy before the Father",
          "Inspires solemn heart-cleansing and daily surrender to the Holy Spirit",
          "Strengthens my confidence that God's loving justice will soon triumph"
        ]
      }
    };
  }

  // 4. Exodus 20:8-11
  if (ref.includes("exodus 20:8") || ref.includes("ex 20:8")) {
    return {
      contextQuestions: [
        {
          question: "Why is the Fourth Commandment (Exodus 20:8-11) unique within the Ten Commandments?",
          options: [
            {
              text: "It serves as God's royal seal, containing His name (Lord God), title (Creator), and jurisdiction (Heaven, Earth, and Sea).",
              isCorrect: true,
              explanation: "The Sabbath command explicitly grounds God's authority in His work as the Creator of the universe."
            },
            {
              text: "It was a temporary ceremonial statute invented exclusively for the Hebrew nation at Mount Sinai.",
              isCorrect: false,
              explanation: "The Sabbath was instituted at the close of Creation week (Genesis 2:1-3) for all humanity before sin."
            },
            {
              text: "It forbade all acts of mercy, charity, and medical care on the holy day.",
              isCorrect: false,
              explanation: "Jesus revealed that 'it is lawful to do well on the sabbath days' (Matthew 12:12)."
            }
          ]
        },
        {
          question: "How does the Sabbath connect Creation to Redemption in Scripture?",
          options: [
            {
              text: "It stands as a memorial of God's finished Creation (Gen 2:2) and a sign of Christ's sanctifying deliverance (Ezek 20:12, Deut 5:15).",
              isCorrect: true,
              explanation: "The Sabbath celebrates both God's creative genius and His power to recreate clean hearts in believers."
            },
            {
              text: "It suggests humans can earn salvation through rigorous physical resting.",
              isCorrect: false,
              explanation: "Sabbath rest is entering into Christ's finished work, ceasing from self-righteous striving (Hebrews 4:10)."
            },
            {
              text: "It replaces spiritual worship with empty traditional rituals.",
              isCorrect: false,
              explanation: "The Sabbath is a delight, holy of the Lord and honorable, designed for deep spiritual communion (Isaiah 58:13)."
            }
          ]
        },
        {
          question: "What is the end-time significance of Sabbath worship in Revelation 14:7?",
          options: [
            {
              text: "The First Angel quotes the Fourth Commandment, calling all humanity to 'worship Him that made heaven, and earth, and the sea.'",
              isCorrect: true,
              explanation: "The Sabbath is the central issue in the final controversy regarding whom we worship as Creator and Lord."
            },
            {
              text: "Revelation indicates that the day of worship would change to the first day of the week.",
              isCorrect: false,
              explanation: "Scripture contains no command changing the holy seventh-day Sabbath."
            },
            {
              text: "It suggests worship timing has no relevance to Christian loyalty.",
              isCorrect: false,
              explanation: "God specifically commanded: 'Remember the sabbath day, to keep it holy.'"
            }
          ]
        }
      ],
      reflectionQ: {
        prompt: "How does keeping the Seventh-day Sabbath deepen your spiritual rest and delight in Jesus?",
        quickAnchors: [
          "Provides sacred rest from secular worry, refocusing my mind on the Creator",
          "Enriches family fellowship, church communion, and compassionate outreach",
          "Serves as a weekly celebration of Christ's sanctifying grace in my life"
        ]
      }
    };
  }

  // 4b. Isaiah 8:20 (6 rotating thought-provoking questions so repeat spaced-repetition reviews present fresh questions & answers)
  if (ref.includes("isaiah 8:20") || ref.includes("isa 8:20")) {
    return {
      contextQuestions: [
        {
          question: "In Isaiah 8:20, why does the prophet pair 'the law' (torah) together with 'the testimony' (te'udah) as a dual test?",
          options: [
            {
              text: "Because God's foundational covenant instruction (Torah) and the witness of His inspired prophets form one indivisible standard for testing every spiritual claim.",
              isCorrect: true,
              explanation: "Isaiah 8:20 unites God's foundational Law and prophetic Testimony as the twofold benchmark of Sola Scriptura."
            },
            {
              text: "Because 'the law' refers to civil royal decrees of King Ahaz while 'the testimony' refers to popular consensus among Judah's elders.",
              isCorrect: false,
              explanation: "In Isaiah 8:16 and 8:20, 'the law' and 'the testimony' refer specifically to God's divine instruction and prophetic revelation bound up among His disciples."
            },
            {
              text: "Because prophetic testimony was given to supersede and set aside the moral requirements of God's written law during times of crisis.",
              isCorrect: false,
              explanation: "In biblical theology, true prophetic testimony always magnifies and upholds God's moral law, never setting it aside."
            }
          ]
        },
        {
          question: "In the immediate historical context of Isaiah 8:19–20, what specific crisis prompted the declaration 'To the law and to the testimony'?",
          options: [
            {
              text: "The people of Judah were being enticed to consult mediums and necromancers—seeking the dead on behalf of the living instead of inquiring of the living God.",
              isCorrect: true,
              explanation: "Isaiah 8:19 exposes the folly of consulting mediums who 'peep and mutter,' calling God's people back to His written Word."
            },
            {
              text: "The priests in Jerusalem had forbidden the public reading of the Pentateuch during the annual sanctuary festivals.",
              isCorrect: false,
              explanation: "The crisis in Isaiah 8:19 was the temptation during Assyrian pressure to turn to occult mediums rather than trusting the Lord of hosts."
            },
            {
              text: "Foreign ambassadors demanded that Judah translate the Hebrew scrolls into Aramaic before entering a military alliance.",
              isCorrect: false,
              explanation: "Isaiah warned against both ungodly confederacies (Isaiah 8:12) and spiritualistic consultation with the dead (Isaiah 8:19)."
            }
          ]
        },
        {
          question: "What does the phrase 'it is because there is no light in them' (Hebrew: shachar — 'no dawn in them') reveal in Isaiah 8:20?",
          options: [
            {
              text: "Any teacher or movement that departs from God's written Word possesses no genuine spiritual illumination or dawning of divine truth within them.",
              isCorrect: true,
              explanation: "The Hebrew noun shachar means 'dawn' or 'morning light'—apart from alignment with Scripture, apparent spiritual wisdom is only darkness."
            },
            {
              text: "Those who study the prophecies without academic training will struggle to understand the chronological timelines of the Old Testament.",
              isCorrect: false,
              explanation: "Isaiah is not contrasting academic ranks; he is contrasting fidelity to God's Word with the darkness of teachings that contradict Scripture."
            },
            {
              text: "Believers who experience seasons of emotional trial have lost God's favor until they perform an outward temple sacrifice.",
              isCorrect: false,
              explanation: "The absence of 'light' in verse 20 describes false teachers who speak contrary to 'this word,' not sincere believers enduring trials."
            }
          ]
        },
        {
          question: "How does Isaiah 8:20 directly parallel the end-time remnant's identifying marks in Revelation 12:17 and 14:12?",
          options: [
            {
              text: "Both passages unite steadfast obedience to the commandments of God ('the law') with holding fast to the testimony of Jesus ('the testimony' / Spirit of Prophecy).",
              isCorrect: true,
              explanation: "From Isaiah 8:20 to Revelation 12:17, God's faithful people are distinguished by honoring both His immutable Law and His prophetic Testimony."
            },
            {
              text: "Both passages teach that visible miracles and supernatural manifestations are the primary proof of a true end-time revival.",
              isCorrect: false,
              explanation: "Scripture warns that false revivals will work great signs and wonders (Matthew 24:24; Revelation 13:13–14); only God's Word tests every spirit."
            },
            {
              text: "Both passages indicate that doctrinal precision becomes secondary once global religious unity is achieved.",
              isCorrect: false,
              explanation: "In the Great Controversy, fidelity to 'this word' stands in direct contrast to compromised religious confederacies."
            }
          ]
        },
        {
          question: "According to the logical structure of Isaiah 8:20, what must a Berean disciple evaluate first when encountering a persuasive spiritual teaching?",
          options: [
            {
              text: "Whether the message speaks in full harmony with the written Law and prophetic Testimony of Scripture, before weighing the speaker's charisma or apparent results.",
              isCorrect: true,
              explanation: "Isaiah 8:20 makes agreement with 'this word' the non-negotiable threshold: 'if they speak not according to this word, it is because there is no light in them.'"
            },
            {
              text: "Whether the teaching produces immediate emotional comfort and harmony within the broader religious community.",
              isCorrect: false,
              explanation: "True peace comes from standing on God's Word, whereas false teachings often promise peace while contradicting divine law."
            },
            {
              text: "Whether the speaker cites ancient philosophical traditions that predate the prophetic writings of Israel.",
              isCorrect: false,
              explanation: "Human antiquity or tradition holds no authority when it speaks contrary to the Law and the Testimony."
            }
          ]
        },
        {
          question: "Looking at Isaiah 8:16 ('Bind up the testimony, seal the law among my disciples') alongside verse 20, how is God's truth preserved during apostasy?",
          options: [
            {
              text: "By committing God's Law and prophetic Testimony into the hearts and minds of faithful disciples who test every voice by the written Word.",
              isCorrect: true,
              explanation: "In Isaiah 8:16–20, the law and testimony are sealed among God's disciples and wielded as the living test of truth amidst national darkness."
            },
            {
              text: "By hiding the sacred scrolls away from the common people so only royal scribes can interpret their meaning.",
              isCorrect: false,
              explanation: "God's Word was sealed within the hearts of His disciples so they could publicly appeal 'to the law and to the testimony!'"
            },
            {
              text: "By adapting the language of the law to blend with the prevailing customs of surrounding nations.",
              isCorrect: false,
              explanation: "Isaiah 8 calls God's remnant to stand distinct from popular fears and confederacies by anchoring wholly in Scripture."
            }
          ]
        }
      ],
      reflectionQ: {
        prompt: "How does testing every idea 'to the law and to the testimony' (Isaiah 8:20) protect your spiritual walk today?",
        quickAnchors: [
          "Grounds my convictions in the plain testimony of Scripture over cultural opinion",
          "Guards my mind against subtle spiritual deceptions through God's Law and Word",
          "Deepens my reverence for the harmony of God's commandments and prophetic truth"
        ]
      }
    };
  }

  // 4c. 2 Timothy 2:15
  if (ref.includes("2 timothy 2:15") || ref.includes("2 tim 2:15")) {
    return {
      contextQuestions: [
        {
          question: "What does 'rightly dividing the word of truth' (orthotomeo) mean in 2 Timothy 2:15?",
          options: [
            {
              text: "Cutting a straight, accurate path through Scripture—interpreting God's Word honestly in its true context without twisting it to fit personal bias.",
              isCorrect: true,
              explanation: "The Greek participle orthotomounta literally means 'cutting straight,' like a craftsman or plowman laying an accurate line of truth."
            },
            {
              text: "Dividing the Bible into parts we choose to obey and parts we choose to ignore.",
              isCorrect: false,
              explanation: "Rightly dividing Scripture means handling the whole counsel of God with fidelity and precision."
            },
            {
              text: "Relying on speculative debate and verbal strife to win theological arguments.",
              isCorrect: false,
              explanation: "In 2 Timothy 2:14, Paul explicitly warns against 'strife of words' that subverts hearers."
            }
          ]
        },
        {
          question: "In 2 Timothy 2:15, whose approval is the diligent Bible student ultimately seeking?",
          options: [
            {
              text: "To present oneself 'approved unto God' (dokimos)—tested and found genuine before the Lord as an unashamed workman.",
              isCorrect: true,
              explanation: "Dokimos describes metal or currency that has passed the test of purity under the Master's eye."
            },
            {
              text: "To win applause and academic credentials from secular critics.",
              isCorrect: false,
              explanation: "The faithful workman seeks God's commendation above human praise."
            },
            {
              text: "To avoid the effort of personal Scripture investigation.",
              isCorrect: false,
              explanation: "Spoudason ('Study' / 'Be diligent') calls for earnest, prayerful dedication to God's Word."
            }
          ]
        },
        {
          question: "How does 2 Timothy 2:15 shape Seventh-day Adventist Bible study methodology?",
          options: [
            {
              text: "It calls every believer to compare Scripture with Scripture (line upon line) with prayerful diligence rather than reading preconceived ideas into the text.",
              isCorrect: true,
              explanation: "True exegesis extracts the divine meaning from the text itself through the guidance of the Holy Spirit."
            },
            {
              text: "It reserves serious Bible interpretation exclusively for ordained clergy.",
              isCorrect: false,
              explanation: "Like the noble Bereans (Acts 17:11), every disciple is called to search the Scriptures daily."
            },
            {
              text: "It treats doctrinal accuracy as unimportant so long as a person is sincere.",
              isCorrect: false,
              explanation: "Paul links unashamed Christian service directly to handling 'the word of truth' accurately."
            }
          ]
        }
      ],
      reflectionQ: {
        prompt: "How does 2 Timothy 2:15 inspire you to be an unashamed workman rightly dividing the Word of truth?",
        quickAnchors: [
          "Commits my daily routine to diligent, prayerful study of the Scriptures",
          "Seeks God's approval above human applause in how I handle His Word",
          "Prepares me to share clear, accurate biblical truth with seeking souls"
        ]
      }
    };
  }

  // 4d. Hebrews 8:1-2 / Hebrews 8:1-6 / Hebrews 11:1 / Matthew 11:28-30 / Romans 1:16 / Psalm 119:11 / Psalm 119:105
  if (ref.includes("hebrews 8:1") || ref.includes("heb 8:1")) {
    return {
      contextQuestions: [
        {
          question: `What does Paul identify as the crowning 'sum' (main point) of his teaching in ${verse.reference}?`,
          options: [
            {
              text: "We have a living High Priest, Jesus Christ, seated at the right hand of the throne of the Majesty in the heavens.",
              isCorrect: true,
              explanation: "Hebrews 8:1–2 anchors our salvation in Christ's actual high-priestly ministry in the heavenly sanctuary."
            },
            {
              text: "That earthly Levitical priests must continue offering animal sacrifices in Jerusalem forever.",
              isCorrect: false,
              explanation: "The earthly types pointed forward to Christ's superior ministry in the heavenly sanctuary."
            },
            {
              text: "That Christ's priestly work ended completely at the cross with no heavenly intercession.",
              isCorrect: false,
              explanation: "Hebrews 8:1–2 affirms that our crucified and risen Lord actively ministers for us in heaven."
            }
          ]
        },
        {
          question: "According to Hebrews 8:2, where does Jesus perform His high-priestly ministry?",
          options: [
            {
              text: "In the sanctuary and 'true tabernacle, which the Lord pitched, and not man'—the heavenly sanctuary.",
              isCorrect: true,
              explanation: "The heavenly sanctuary is the great original of which Moses' earthly tabernacle was a shadow and copy (Hebrews 8:5)."
            },
            {
              text: "Only as a metaphor in the human imagination with no real heavenly sanctuary.",
              isCorrect: false,
              explanation: "Hebrews contrasts the earthly copy with the 'true' (alethinos—real, authentic) sanctuary in heaven."
            },
            {
              text: "In an earthly political throne room built by human hands.",
              isCorrect: false,
              explanation: "Scripture explicitly states the true tabernacle was pitched by the Lord, and not man."
            }
          ]
        },
        {
          question: `Why is ${verse.reference} a cornerstone of Seventh-day Adventist sanctuary theology?`,
          options: [
            {
              text: "It proves the reality of the two-apartment heavenly sanctuary where Christ applies His atoning blood and mediates the New Covenant.",
              isCorrect: true,
              explanation: "Understanding Christ's ministry in the heavenly sanctuary illuminates both the cross and the pre-advent judgment."
            },
            {
              text: "It suggests believers must approach God through human priests rather than through Christ.",
              isCorrect: false,
              explanation: "Because Jesus is our High Priest, we are invited to come boldly unto the throne of grace (Hebrews 4:16)."
            },
            {
              text: "It disconnects the gospel of grace from the sanctuary message.",
              isCorrect: false,
              explanation: "The sanctuary is God's grand visual and prophetic revelation of the plan of salvation."
            }
          ]
        }
      ],
      reflectionQ: {
        prompt: `How does knowing Jesus is ministering for you right now in the true heavenly sanctuary (${verse.reference}) strengthen your faith?`,
        quickAnchors: [
          "Gives me boldness to draw near to God's throne of grace in daily prayer",
          "Anchors my assurance in Christ's living intercession as my High Priest",
          "Deepens my gratitude for the New Covenant written upon my heart"
        ]
      }
    };
  }

  // 5. Dynamic Clause-Grounded 6-Question Pool for Any Other Specific Bible Verse (rotates questions & answers across spaced-repetition visits)
  const isBoilerplateContext = (ctx?: string) =>
    !ctx ||
    /^(?:Scripture committed to memory|Active recall study scheduled|Full scripture passage scheduled|This scripture was bookmarked|This scripture reference was flagged)/i.test(
      ctx.trim()
    );

  const cleanText = verse.text.replace(/\s+/g, " ").trim();
  const clauses = cleanText
    .split(/(?<=[;:,—.!?])\s+|\s+(?:for|because|that|therefore|but|yet|and)\s+/i)
    .map((c) => c.trim())
    .filter((c) => c.length >= 10);
  const openingClause = (clauses[0] || cleanText).replace(/[.,;:]+$/, "");
  const middleClause = (clauses.length > 2 ? clauses[Math.floor(clauses.length / 2)] : clauses[1] || cleanText).replace(/[.,;:]+$/, "");
  const concludingClause = (clauses.length > 1 ? clauses[clauses.length - 1] : cleanText).replace(/[.,;:]+$/, "");
  const shortExcerpt = cleanText.length > 125 ? `${cleanText.slice(0, 122).trim()}...` : cleanText;

  const sigWords = cleanText
    .replace(/[^a-zA-Z\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length >= 5 && !COMMON_STOP_WORDS.has(w.toLowerCase()));
  const primaryTerm = verse.keywords?.[0] || sigWords[0] || "covenant truth";
  const secondaryTerm = verse.keywords?.[1] || sigWords[sigWords.length - 1] || sigWords[1] || "faithful obedience";

  const meaningfulContext = !isBoilerplateContext(verse.theologicalContext)
    ? verse.theologicalContext!.trim()
    : `${verse.reference} declares: “${shortExcerpt}” — establishing God's authoritative truth for faith, obedience, and spiritual discernment.`;

  return {
    contextQuestions: [
      {
        question: `What is the central theological principle established by the declaration in ${verse.reference}?`,
        options: [
          {
            text: meaningfulContext,
            isCorrect: true,
            explanation: `${verse.reference} directly anchors the believer in the plain testimony of God's inspired Word.`
          },
          {
            text: `That the counsel in ${verse.reference} was restricted to a local ancient setting and does not bind the conscience of New Covenant believers.`,
            isCorrect: false,
            explanation: "All Scripture is God-breathed and remains authoritative for doctrine, reproof, correction, and instruction in righteousness (2 Timothy 3:16)."
          },
          {
            text: `That sincere human tradition and subjective spiritual impressions can modify the plain statement of ${verse.reference}.`,
            isCorrect: false,
            explanation: "In historic Seventh-day Adventist exegesis (Sola Scriptura), God's written Word is the supreme standard that tests all traditions."
          }
        ]
      },
      {
        question: `How do the clauses within ${verse.reference} build upon one another to form its biblical argument?`,
        options: [
          {
            text: `By connecting its opening premise (“${openingClause}”) directly to its decisive outcome (“${concludingClause}”).`,
            isCorrect: true,
            explanation: `Each clause in ${verse.reference} works in harmony to reveal cause, covenant obligation, and spiritual result.`
          },
          {
            text: `By contrasting the second clause against the first in order to cancel out the opening statement of ${verse.reference}.`,
            isCorrect: false,
            explanation: "Biblical clauses in a single precept reinforce and illuminate one another rather than canceling each other out."
          },
          {
            text: `By separating inward faith from outward conduct so that the conclusion of ${verse.reference} remains purely symbolic.`,
            isCorrect: false,
            explanation: "Scripture consistently unites inward heart conviction with practical, lived obedience."
          }
        ]
      },
      {
        question: `When examining the emphasis on "${primaryTerm}" and "${secondaryTerm}" in ${verse.reference}, what discernment is required of the reader?`,
        options: [
          {
            text: `To recognize how "${primaryTerm}" and "${secondaryTerm}" anchor the verse's call to covenant loyalty and Christ-centered transformation.`,
            isCorrect: true,
            explanation: `The specific vocabulary of ${verse.reference} was chosen by the Holy Spirit to guide both our doctrinal understanding and daily walk.`
          },
          {
            text: `To treat "${primaryTerm}" as an allegory that detaches ${verse.reference} from literal obedience to God's revealed will.`,
            isCorrect: false,
            explanation: "Historic-grammatical exegesis honors the plain, literal meaning of the biblical text unless the context clearly employs a prophetic symbol."
          },
          {
            text: `To view "${secondaryTerm}" as a work of human merit accomplished independently of the Holy Spirit's enabling grace.`,
            isCorrect: false,
            explanation: "Every call to faithfulness in Scripture is fulfilled only through the indwelling grace and power of Jesus Christ."
          }
        ]
      },
      {
        question: `Why is the concluding thought of ${verse.reference} (“${concludingClause}”) essential to the passage's full meaning?`,
        options: [
          {
            text: `Because it brings the verse to its spiritual verdict, showing the practical consequence or promise that flows from "${openingClause}".`,
            isCorrect: true,
            explanation: `The closing clause of ${verse.reference} seals the passage's warning or promise so the reader knows why the truth matters eternally.`
          },
          {
            text: `Because it narrows the scope of ${verse.reference} so that it applies only to temple priests rather than to every disciple.`,
            isCorrect: false,
            explanation: "God's Word addresses the heart and conscience of every believer who seeks to walk in His light."
          },
          {
            text: `Because it suggests that doctrinal discernment can be postponed until after the close of human probation.`,
            isCorrect: false,
            explanation: "Scripture calls us to test, believe, and obey God's Word today while mercy lingers."
          }
        ]
      },
      {
        question: `Viewing ${verse.reference} through the lens of the Great Controversy, how does this passage safeguard the believer?`,
        options: [
          {
            text: `By equipping the mind with the specific truth of “${middleClause}” so the believer can distinguish divine revelation from subtle counterfeit teachings.`,
            isCorrect: true,
            explanation: `Treasuring the exact words of ${verse.reference} fortifies the conscience when tested by spiritual deception.`
          },
          {
            text: `By promising that believers who memorize ${verse.reference} will never encounter trials or ideological opposition.`,
            isCorrect: false,
            explanation: "Scripture does not promise exemption from trial, but rather divine light and victory through Christ amidst the conflict."
          },
          {
            text: `By replacing personal investigation of the Bible with reliance on popular religious consensus.`,
            isCorrect: false,
            explanation: "In the Great Controversy, individual accountability before God's Word is our vital safeguard."
          }
        ]
      },
      {
        question: `How does ${verse.reference} call for practical life reform in harmony with Seventh-day Adventist discipleship?`,
        options: [
          {
            text: `By calling us to internalize “${openingClause}” and allow the Holy Spirit to reproduce its righteousness in our daily choices and witness.`,
            isCorrect: true,
            explanation: `True mastery of ${verse.reference} moves from memory into living character and compassionate witness.`
          },
          {
            text: `By treating ${verse.reference} as an academic proof-text detached from humility, prayer, and Christlike love.`,
            isCorrect: false,
            explanation: "Sound doctrine and Christlike character are inseparable in genuine biblical discipleship."
          },
          {
            text: `By implying that outward conformity is sufficient even if the heart remains unyielding to God's Spirit.`,
            isCorrect: false,
            explanation: "God looks upon the heart and writes His law and truth upon the inward life (Hebrews 8:10)."
          }
        ]
      }
    ],
    reflectionQ: {
      prompt: `How does the truth of ${verse.reference} inspire your daily walk with God and your witness to others today?`,
      quickAnchors: [
        `Anchors my heart daily in the specific promise and counsel of ${verse.reference}`,
        "Inspires me to share this biblical truth with kindness and conviction",
        "Deepens my trust and obedience to Christ through His living Word"
      ]
    }
  };
}

/**
 * Helper to split text into tokens (words and punctuation) for the cloze challenge
 */
interface VerseToken {
  id: number;
  originalText: string;
  cleanWord: string;
  isKeyWord: boolean;
  isBlank: boolean;
  userAnswer: string | null;
  isCorrect: boolean | null;
}

const COMMON_STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with",
  "by", "is", "are", "was", "were", "be", "been", "being", "have", "has", "had",
  "do", "does", "did", "as", "if", "that", "this", "these", "those", "it", "its",
  "so", "no", "not", "my", "your", "his", "her", "our", "their", "unto", "ye", "thee", "thou", "thy"
]);

const QUIZ_ROTATION_STORAGE_KEY = "stba_verse_quiz_rotation_v2";

interface VerseQuizRotationRecord {
  visits: number;
  lastPermIdx: number;
  lastQuestionIndices: number[];
}

function getAndAdvanceVerseRotation(verseRef: string, totalQuestions: number): {
  selectedIndices: number[];
  targetPositions: number[];
} {
  const positionPermutations = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0]
  ];

  const key = (verseRef || "default").toLowerCase().trim();
  let store: Record<string, VerseQuizRotationRecord> = {};
  try {
    if (typeof window !== "undefined") {
      const raw = localStorage.getItem(QUIZ_ROTATION_STORAGE_KEY);
      if (raw) store = JSON.parse(raw) || {};
    }
  } catch {}

  const prev = store[key] || { visits: 0, lastPermIdx: -1, lastQuestionIndices: [] };
  const visitNum = prev.visits;

  // 1. Pick a permutation of [A, B, C] (0, 1, 2) that is guaranteed NEVER to match lastPermIdx
  const candidatePermIndices = positionPermutations
    .map((_, idx) => idx)
    .filter((idx) => idx !== prev.lastPermIdx);
  const chosenPermIdx =
    candidatePermIndices[(visitNum + Math.floor(Math.random() * candidatePermIndices.length)) % candidatePermIndices.length];
  const targetPositions = positionPermutations[chosenPermIdx];

  // 2. Select 3 questions from the pool that rotate across visits so repeat reviews (e.g., 2 weeks later)
  // present different questions & different answers rather than repeating the exact same set
  let selectedIndices: number[] = [0, 1, 2];
  if (totalQuestions > 3) {
    const allIndices = Array.from({ length: totalQuestions }, (_, i) => i);
    // Prioritize questions that were NOT shown in the immediately preceding review of this verse
    const unseenLastTime = allIndices.filter((idx) => !prev.lastQuestionIndices.includes(idx));
    const seenLastTime = allIndices.filter((idx) => prev.lastQuestionIndices.includes(idx));

    // Rotate starting offset by visitNum so even beyond 2 cycles the combination shifts
    const rotatedUnseen = unseenLastTime.map((_, i) => unseenLastTime[(i + visitNum) % unseenLastTime.length]);
    const rotatedSeen = seenLastTime.map((_, i) => seenLastTime[(i + visitNum) % Math.max(1, seenLastTime.length)]);
    selectedIndices = [...rotatedUnseen, ...rotatedSeen].slice(0, 3);
  }

  try {
    if (typeof window !== "undefined") {
      store[key] = {
        visits: visitNum + 1,
        lastPermIdx: chosenPermIdx,
        lastQuestionIndices: selectedIndices
      };
      localStorage.setItem(QUIZ_ROTATION_STORAGE_KEY, JSON.stringify(store));
    }
  } catch {}

  return { selectedIndices, targetPositions };
}

function scrambleQuizQuestions(
  raw: {
    contextQuestions: ContextQuestionData[];
    reflectionQ: ReflectionAnchorData;
  },
  verseRef: string
): {
  contextQuestions: ContextQuestionData[];
  reflectionQ: ReflectionAnchorData;
} {
  const pool = raw.contextQuestions;
  const { selectedIndices, targetPositions } = getAndAdvanceVerseRotation(verseRef, pool.length);
  const activeQuestions = selectedIndices.map((idx) => pool[idx]).filter(Boolean);

  const scrambledQuestions = activeQuestions.map((q, qIdx) => {
    const correctOpt = q.options.find((o) => o.isCorrect);
    const wrongOpts = q.options
      .filter((o) => !o.isCorrect)
      .sort(() => Math.random() - 0.5);

    if (!correctOpt || q.options.length !== 3) {
      return {
        ...q,
        options: [...q.options].sort(() => Math.random() - 0.5)
      };
    }

    const targetPos = targetPositions[qIdx % 3];
    const arranged: typeof q.options = [];
    let wrongIdx = 0;
    for (let i = 0; i < 3; i++) {
      if (i === targetPos) {
        arranged.push(correctOpt);
      } else {
        arranged.push(wrongOpts[wrongIdx++]);
      }
    }

    return {
      ...q,
      options: arranged
    };
  });

  return {
    ...raw,
    contextQuestions: scrambledQuestions
  };
}

export const MiniQuizComponent: React.FC<MiniQuizComponentProps> = ({
  verse,
  sabbathMode = false,
  activeStep: propActiveStep,
  onStepChange,
  onComplete,
  onOpenFullRecall
}) => {
  const { showConfetti } = useApp();
  const quizData = useMemo(() => scrambleQuizQuestions(getVerseQuizData(verse), verse.reference), [verse]);

  // Steps: 1 = Passage Context (3 Questions), 2 = Key Phrases (Cloze Recall), 3 = Personal Anchor
  const [internalStep, setInternalStep] = useState<1 | 2 | 3>(propActiveStep || 1);
  const activeStep = propActiveStep !== undefined ? propActiveStep : internalStep;

  const changeStep = (step: 1 | 2 | 3) => {
    setInternalStep(step);
    onStepChange?.(step);
  };

  // -------------------------------------------------------------
  // STEP 1 STATE: 3 CONTEXT QUESTIONS
  // -------------------------------------------------------------
  const [contextQIndex, setContextQIndex] = useState<number>(0); // 0, 1, 2
  const [contextAnswers, setContextAnswers] = useState<Array<{ selectedIdx: number; isCorrect: boolean } | null>>([
    null,
    null,
    null
  ]);

  const [wrongOptionIndices, setWrongOptionIndices] = useState<Record<number, number[]>>({});

  const handleSelectContextOption = (optionIdx: number) => {
    // If already answered correctly for this question, ignore duplicate clicks while auto-advancing
    if (contextAnswers[contextQIndex]?.isCorrect) return;

    const isCorrect = quizData.contextQuestions[contextQIndex].options[optionIdx].isCorrect;

    if (isCorrect) {
      playCorrectAnswerSound();
      const updated = [...contextAnswers];
      updated[contextQIndex] = { selectedIdx: optionIdx, isCorrect: true };
      setContextAnswers(updated);

      // Automatically move forward to the next question (or Step 2 after Question 3)
      const currentQ = contextQIndex;
      setTimeout(() => {
        if (currentQ < 2) {
          setContextQIndex(currentQ + 1);
        } else {
          changeStep(2);
        }
      }, 750);
    } else {
      // Mark this option as tried/wrong in red so the user can immediately click the correct option to advance
      setWrongOptionIndices((prev) => {
        const existing = prev[contextQIndex] || [];
        if (existing.includes(optionIdx)) return prev;
        return { ...prev, [contextQIndex]: [...existing, optionIdx] };
      });
    }
  };

  // -------------------------------------------------------------
  // STEP 2 STATE: KEY PHRASES CLOZE CHALLENGE
  // Start by hiding 3-5 key words. If user clicks right answer, celebration sound.
  // If user gets a word wrong, add another hidden word!
  // If user gets all correct, confetti celebration reward!
  // -------------------------------------------------------------
  const [hiddenWordCount, setHiddenWordCount] = useState<number>(() => {
    // Initial hidden count: 3 to 4 words depending on verse length
    const rawWords = verse.text.split(/\s+/).filter((w) => w.length > 2);
    return Math.min(4, Math.max(3, Math.floor(rawWords.length / 4)));
  });

  const [activeBlankIndex, setActiveBlankIndex] = useState<number>(0);
  const [clozeCompleted, setClozeCompleted] = useState<boolean>(false);
  const [penaltyMessage, setPenaltyMessage] = useState<string | null>(null);

  // Parse and identify distinct key words from the verse (never duplicate case-insensitive words like "Here"/"here")
  const { tokens, blankTokens, wordBankOptions } = useMemo(() => {
    const rawWords = verse.text.split(/\s+/);
    const tokenList: VerseToken[] = [];
    const seenLower = new Set<string>();
    const eligibleIndices: number[] = [];

    rawWords.forEach((wordWithPunc, idx) => {
      const clean = wordWithPunc.replace(/[^a-zA-Z0-9]/g, "");
      const lower = clean.toLowerCase();
      const isKey = clean.length >= 4 && !COMMON_STOP_WORDS.has(lower);
      tokenList.push({
        id: idx,
        originalText: wordWithPunc,
        cleanWord: clean,
        isKeyWord: isKey,
        isBlank: false,
        userAnswer: null,
        isCorrect: null
      });

      if (isKey && !seenLower.has(lower)) {
        seenLower.add(lower);
        eligibleIndices.push(idx);
      }
    });

    // If not enough long distinct words, allow shorter distinct ones
    if (eligibleIndices.length < hiddenWordCount) {
      rawWords.forEach((w, idx) => {
        const clean = w.replace(/[^a-zA-Z0-9]/g, "");
        const lower = clean.toLowerCase();
        if (clean.length >= 3 && !eligibleIndices.includes(idx) && !seenLower.has(lower)) {
          seenLower.add(lower);
          eligibleIndices.push(idx);
        }
      });
    }

    // Randomly pick `hiddenWordCount` distinct eligible words across the verse, keeping reading order
    const shuffledPool = [...eligibleIndices];
    for (let i = shuffledPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledPool[i], shuffledPool[j]] = [shuffledPool[j], shuffledPool[i]];
    }
    const selectedIndices = shuffledPool
      .slice(0, Math.min(hiddenWordCount, shuffledPool.length))
      .sort((a, b) => a - b);

    const blanks: VerseToken[] = [];
    tokenList.forEach((token) => {
      if (selectedIndices.includes(token.id)) {
        token.isBlank = true;
        blanks.push(token);
      }
    });

    // Create word bank containing distinct target words plus smart shuffled distractors
    const targetWords = blanks.map((b) => b.cleanWord);
    const distractorPool = [
      "righteousness", "covenant", "commandments", "faith", "sanctuary",
      "testimony", "grace", "patience", "glory", "truth", "redemption", "mercy"
    ].filter((d) => !targetWords.some((t) => t.toLowerCase() === d.toLowerCase()));

    for (let i = distractorPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [distractorPool[i], distractorPool[j]] = [distractorPool[j], distractorPool[i]];
    }

    const distractors = distractorPool.slice(0, Math.max(2, 6 - targetWords.length));

    // Combine with case-insensitive deduplication and Fisher-Yates shuffle
    const bankMap = new Map<string, string>();
    [...targetWords, ...distractors].forEach((w) => {
      const key = w.toLowerCase();
      if (!bankMap.has(key)) bankMap.set(key, w);
    });
    const allBank = Array.from(bankMap.values());
    for (let i = allBank.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allBank[i], allBank[j]] = [allBank[j], allBank[i]];
    }

    return {
      tokens: tokenList,
      blankTokens: blanks,
      wordBankOptions: allBank
    };
  }, [verse.text, hiddenWordCount]);

  // Track user answers for each blank token
  const [filledAnswers, setFilledAnswers] = useState<Record<number, { word: string; isCorrect: boolean }>>({});

  // Reset or adjust blank focus when blank tokens change
  useEffect(() => {
    // Find first unfilled blank
    const firstUnfilled = blankTokens.findIndex((b) => !filledAnswers[b.id]);
    if (firstUnfilled !== -1) {
      setActiveBlankIndex(firstUnfilled);
    }
  }, [blankTokens, filledAnswers]);

  // Handle user clicking a word in the word bank for the currently active blank
  const handleSelectBankWord = (word: string) => {
    if (clozeCompleted || blankTokens.length === 0) return;

    const currentBlank = blankTokens[activeBlankIndex];
    if (!currentBlank) return;

    const isMatch = word.toLowerCase() === currentBlank.cleanWord.toLowerCase();

    if (isMatch) {
      // 1. Play celebration sound!
      playCorrectAnswerSound();

      // 2. Mark this blank as correct
      const updated = {
        ...filledAnswers,
        [currentBlank.id]: { word, isCorrect: true }
      };
      setFilledAnswers(updated);
      setPenaltyMessage(null);

      // Check if ALL blanks are now answered correctly
      const allDone = blankTokens.every((b) => b.id === currentBlank.id || updated[b.id]?.isCorrect);

      if (allDone) {
        setClozeCompleted(true);
        // Play hooray sound & trigger fun confetti celebration!
        playHooraySound();
        showConfetti("recall", `Superb! All ${blankTokens.length} key words accurately recalled!`);
        setTimeout(() => {
          changeStep(3);
        }, 900);
      } else {
        // Move to next unfilled blank
        const nextIdx = blankTokens.findIndex((b, idx) => idx !== activeBlankIndex && !updated[b.id]?.isCorrect);
        if (nextIdx !== -1) {
          setActiveBlankIndex(nextIdx);
        }
      }
    } else {
      // WRONG ANSWER:
      // "If they get any word wrong, the prompt will add another hidden word to make it a bit more challenging."
      const totalEligible = tokens.filter((t) => t.isKeyWord || t.cleanWord.length >= 3).length;
      if (hiddenWordCount < totalEligible) {
        setHiddenWordCount((prev) => prev + 1);
        setPenaltyMessage("Added +1 additional hidden word to challenge your recall! Keep going.");
      } else {
        setPenaltyMessage("Incorrect word choice. Look closely at the phrase structure and try again!");
      }
    }
  };

  // -------------------------------------------------------------
  // STEP 3 STATE: PERSONAL DEVOTIONAL ANCHOR
  // -------------------------------------------------------------
  const [selectedAnchor, setSelectedAnchor] = useState<string>("");
  const [reflectionText, setReflectionText] = useState<string>("");

  const handleSubmitAll = () => {
    const correctContextCount = contextAnswers.filter((a) => a?.isCorrect).length;
    const contextScore = Math.round((correctContextCount / 3) * 50);
    const clozeScore = clozeCompleted ? 50 : 25;
    const totalScore = Math.min(100, contextScore + clozeScore);

    onComplete(
      totalScore,
      {
        contextAnswers,
        clozeWordCount: blankTokens.length,
        reflectionAnchor: selectedAnchor
      },
      reflectionText || selectedAnchor
    );
  };

  const currentContextData = quizData.contextQuestions[contextQIndex];
  const currentContextAnswer = contextAnswers[contextQIndex];

  return (
    <div className="space-y-3 text-left" id="mini-recall-quiz-container">
      {/* STEP INDICATOR TABS */}
      <div className="grid grid-cols-4 items-center border-y border-[#1E325C]/80 py-2 text-center">
        {[
          { step: 1 as const, num: "1.", labelTop: "Passage", labelBottom: "Context" },
          { step: 2 as const, num: "2.", labelTop: "Key", labelBottom: "Phrases" },
          { step: 3 as const, num: "3.", labelTop: "Personal", labelBottom: "Anchor" }
        ].map((s) => {
          const isDone = s.step < activeStep;
          const isCurrent = s.step === activeStep;

          return (
            <button
              key={s.step}
              onClick={() => {
                if (isDone || isCurrent) changeStep(s.step);
              }}
              className={`relative px-2 py-0.5 text-xs sm:text-[13px] font-serif transition-all flex flex-col items-center justify-center border-r border-[#1E325C]/80 cursor-pointer ${
                isCurrent
                  ? "text-[#F2C65E] font-bold"
                  : isDone
                  ? "text-[#D5DFEE] hover:text-[#F2C65E]"
                  : "text-[#B2C0D8]/75"
              }`}
            >
              <span className="leading-tight">
                {s.num} {s.labelTop}
              </span>
              <span className="leading-tight">{s.labelBottom}</span>
              {isCurrent && (
                <span className="absolute -bottom-2 left-2 right-2 h-[2px] bg-gradient-to-r from-transparent via-[#F2C65E] to-transparent shadow-[0_0_12px_#F2C65E]" />
              )}
            </button>
          );
        })}

        <div className="flex items-center justify-center px-2">
          <span className="text-xs sm:text-[13px] font-serif text-[#F2C65E] font-bold">
            Step {activeStep} of 3
          </span>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {/* ========================================================================= */}
        {/* STEP 1: PASSAGE CONTEXT (3 QUESTIONS WITH SOUND ON CORRECT ANSWER)        */}
        {/* ========================================================================= */}
        {activeStep === 1 && (
          <motion.div
            key={`step-1-q-${contextQIndex}`}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="space-y-2.5"
          >
            {/* Header with question counter badge */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-[#E5B34B]">
                <HelpCircle className="w-4 h-4 text-[#E5B34B] shrink-0" />
                <span className="text-[11px] font-serif uppercase tracking-[0.14em] font-bold text-[#E5B34B]">
                  Context Question {contextQIndex + 1} of 3
                </span>
              </div>
              <div className="flex items-center space-x-1.5">
                {[0, 1, 2].map((idx) => {
                  const ans = contextAnswers[idx];
                  return (
                    <span
                      key={idx}
                      className={`w-2 h-2 rounded-full transition-all ${
                        idx === contextQIndex
                          ? "bg-[#F2C65E] scale-125 shadow-[0_0_8px_#F2C65E]"
                          : ans?.isCorrect
                          ? "bg-emerald-400"
                          : ans !== null
                          ? "bg-rose-400"
                          : "bg-[#263C6A]"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            <h4 className="text-sm sm:text-base font-serif font-bold text-white leading-snug pl-6">
              {currentContextData.question}
            </h4>

            {/* Context Question Options */}
            <div className="space-y-2 pt-0.5">
              {currentContextData.options.map((opt, idx) => {
                const isCorrectlyAnswered = currentContextAnswer?.isCorrect && currentContextAnswer.selectedIdx === idx;
                const isWrongTry = (wrongOptionIndices[contextQIndex] || []).includes(idx);

                let btnStyle =
                  "border-[#1C305C]/80 hover:border-[#E5B34B]/60 bg-[#08152F]/75 text-[#D8E2F2] hover:bg-[#0D1E42]/80";
                let letterStyle = "text-[#E8BC57]";

                if (isCorrectlyAnswered) {
                  btnStyle =
                    "border-emerald-400/90 bg-gradient-to-r from-emerald-950/90 via-emerald-900/80 to-emerald-950/90 text-white shadow-[0_0_24px_rgba(16,185,129,0.35)]";
                  letterStyle = "text-emerald-400";
                } else if (isWrongTry) {
                  btnStyle = "border-rose-400/75 bg-rose-950/65 text-rose-100";
                  letterStyle = "text-rose-400";
                } else if (currentContextAnswer?.isCorrect) {
                  btnStyle = "border-[#16274C]/60 opacity-45 bg-[#061024]/50 text-[#8EA2C4]";
                }

                return (
                  <button
                    key={idx}
                    onClick={() => handleSelectContextOption(idx)}
                    disabled={Boolean(currentContextAnswer?.isCorrect)}
                    className={`w-full text-left py-2.5 px-3 rounded-2xl border text-xs sm:text-[13px] leading-snug transition-all cursor-pointer flex items-center space-x-3 ${btnStyle}`}
                  >
                    <span className={`font-serif font-bold text-base sm:text-lg shrink-0 w-5 text-center ${letterStyle}`}>
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <div className="flex-1">
                      <p className="font-sans text-[#E6ECF8]">{opt.text}</p>
                    </div>
                    {isCorrectlyAnswered && (
                      <Check className="w-5 h-5 text-emerald-400 shrink-0" />
                    )}
                    {isWrongTry && (
                      <X className="w-5 h-5 text-rose-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* ========================================================================= */}
        {/* STEP 2: KEY PHRASES (ADAPTIVE BLANKS WITH REWARD & PENALTY ADDITION)      */}
        {/* ========================================================================= */}
        {activeStep === 2 && (
          <motion.div
            key="step-2"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="space-y-3.5"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5 text-[#E8BC57]">
                  <Brain className="w-4 h-4" />
                  <span className="text-xs font-serif uppercase tracking-widest font-extrabold">
                    Key Phrase Recall Challenge
                  </span>
                </div>
                <span className="text-[11px] font-mono font-bold text-[#B2C0D8]">
                  {blankTokens.filter((b) => filledAnswers[b.id]?.isCorrect).length}/{blankTokens.length} Words Recalled
                </span>
              </div>
              <p className="text-xs text-[#B2C0D8]">
                Recall the missing words. Tap a blank slot, then choose the matching word from the bank below:
              </p>
            </div>

            {/* Penalty Notification banner when an incorrect word was clicked */}
            {penaltyMessage && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-2.5 bg-rose-950/70 border border-rose-400/50 rounded-xl flex items-center space-x-2 text-rose-200 text-xs font-sans"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span className="font-medium">{penaltyMessage}</span>
              </motion.div>
            )}

            {/* Interactive Passage View with Blank Slots */}
            <div className="p-4 rounded-2xl bg-[#08152F]/90 border border-[#E5B34B]/35 text-[#E6ECF8] leading-relaxed font-serif text-sm sm:text-base">
              <span className="inline">
                {tokens.map((token) => {
                  if (!token.isBlank) {
                    return <span key={token.id}>{token.originalText} </span>;
                  }

                  const blankIndex = blankTokens.findIndex((b) => b.id === token.id);
                  const isCurrentBlank = activeBlankIndex === blankIndex;
                  const answer = filledAnswers[token.id];

                  if (answer && answer.isCorrect) {
                    return (
                      <span
                        key={token.id}
                        className="inline-flex items-center px-2 py-0.5 mx-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-400/60 text-xs sm:text-sm"
                      >
                        <Check className="w-3 h-3 mr-1 text-emerald-400" />
                        {answer.word}
                      </span>
                    );
                  }

                  return (
                    <button
                      key={token.id}
                      onClick={() => setActiveBlankIndex(blankIndex)}
                      className={`inline-flex items-center px-2.5 py-0.5 mx-1 rounded-lg border font-mono text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                        isCurrentBlank
                          ? "bg-gradient-to-r from-[#2D2414] to-[#1A243B] text-[#F2C65E] border-[#F2C65E] ring-2 ring-[#F2C65E]/40 shadow-[0_0_12px_rgba(242,198,94,0.3)]"
                          : "bg-[#102042] text-[#E8BC57] border-[#E5B34B]/45 hover:bg-[#172C59]"
                      }`}
                    >
                      <span>Slot #{blankIndex + 1}</span>
                    </button>
                  );
                })}
              </span>
            </div>

            {/* Word Bank Chips */}
            {!clozeCompleted ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-[#B2C0D8] font-bold">
                    Select word for Slot #{activeBlankIndex + 1}:
                  </span>
                  <span className="text-[10px] font-mono text-[#E8BC57] font-extrabold uppercase">
                    Active Target: Blank #{activeBlankIndex + 1}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {wordBankOptions.map((word, idx) => {
                    const lowerWord = word.toLowerCase();
                    const requiredCount = blankTokens.filter(
                      (b) => b.cleanWord.toLowerCase() === lowerWord
                    ).length;
                    const filledCount = Object.values(filledAnswers).filter(
                      (a: { word: string; isCorrect: boolean }) =>
                        a && a.word.toLowerCase() === lowerWord && a.isCorrect
                    ).length;
                    const isAlreadyUsed = requiredCount > 0 ? filledCount >= requiredCount : filledCount > 0;

                    return (
                      <button
                        key={`${word}-${idx}`}
                        onClick={() => handleSelectBankWord(word)}
                        disabled={isAlreadyUsed}
                        className={`p-2.5 rounded-xl border text-xs font-mono font-bold transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
                          isAlreadyUsed
                            ? "bg-[#061024] border-[#15254A] text-[#5B7099] opacity-40 line-through cursor-not-allowed"
                            : "bg-[#0B1A3A] border-[#243B6E] text-white hover:border-[#E5B34B] hover:bg-[#132652] shadow-2xs active:scale-95"
                        }`}
                      >
                        <span>{word}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="p-3 bg-emerald-500/15 border border-emerald-400/50 rounded-xl text-center space-y-1"
              >
                <div className="flex items-center justify-center space-x-2 text-emerald-300 font-bold text-sm font-serif">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <span>Passage Key Words Successfully Mastered!</span>
                </div>
                <p className="text-xs text-emerald-200/90 font-sans max-w-sm mx-auto">
                  All {blankTokens.length} missing doctrinal keywords retrieved accurately. Advancing...
                </p>
              </motion.div>
            )}
          </motion.div>
        )}

        {/* ========================================================================= */}
        {/* STEP 3: PERSONAL DEVOTIONAL ANCHOR & SUBMIT                               */}
        {/* ========================================================================= */}
        {activeStep === 3 && (
          <motion.div
            key="step-3"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <div className="flex items-center space-x-1.5 text-[#E8BC57]">
                <Feather className="w-4 h-4" />
                <span className="text-xs font-serif uppercase tracking-widest font-extrabold">
                  Personal Reflection Anchor
                </span>
              </div>
              <h4 className="text-xs sm:text-sm font-serif font-bold text-white leading-snug">
                {quizData.reflectionQ?.prompt || "How does this truth transform your walk with Christ today?"}
              </h4>
            </div>

            {/* Quick Reflection Anchors */}
            <div className="space-y-1.5 pt-1">
              <span className="text-[11px] font-mono text-[#B2C0D8] block font-semibold">
                Quick Devotional Anchors (Tap to choose):
              </span>
              <div className="space-y-1.5">
                {(quizData.reflectionQ?.quickAnchors || []).map((anchor, idx) => {
                  const isSelected = selectedAnchor === anchor;
                  return (
                    <button
                      key={idx}
                      onClick={() => {
                        setSelectedAnchor(anchor);
                        setReflectionText(anchor);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border text-xs font-sans transition-all cursor-pointer flex items-start space-x-2 ${
                        isSelected
                          ? "bg-gradient-to-r from-[#2D2414]/90 via-[#16223B]/95 to-[#2D2414]/90 border-[#E5B34B]/80 text-white shadow-[0_0_16px_rgba(229,179,75,0.22)] font-medium"
                          : "bg-[#08152F]/75 border-[#1C305C]/80 text-[#D8E2F2] hover:border-[#E5B34B]/50"
                      }`}
                    >
                      <Sparkles className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isSelected ? "text-[#F2C65E]" : "text-[#8EA2C4]"}`} />
                      <span>{anchor}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Personal Note */}
            <div className="space-y-1 pt-1">
              <label className="text-[11px] font-mono text-[#B2C0D8] block font-semibold">
                Personalize & edit in your own words:
              </label>
              <textarea
                value={reflectionText}
                onChange={(e) => setReflectionText(e.target.value)}
                placeholder="Write a brief personal prayer, conviction, or practical application..."
                rows={2}
                className="w-full text-xs p-2.5 rounded-xl border border-[#243B6E] bg-[#061024] text-white placeholder-[#7A8FB5] outline-none focus:ring-1 focus:ring-[#E5B34B] transition-all resize-none font-sans"
              />
            </div>

            {/* SUBMIT ACTIONS STRIP */}
            <div className="pt-3 pb-3 flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                onClick={onOpenFullRecall}
                className="text-xs text-[#E8BC57] hover:text-[#F2C65E] font-mono font-bold underline flex items-center space-x-1 cursor-pointer order-2 sm:order-1"
              >
                <span>Go to Full Recall Session</span>
                <ArrowRight className="w-3 h-3" />
              </button>

              <button
                onClick={handleSubmitAll}
                className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-b from-[#132852] via-[#0B1936] to-[#071024] border border-[#E5B34B]/75 text-white text-xs font-bold font-mono rounded-xl shadow-[0_0_18px_rgba(229,179,75,0.28)] hover:shadow-[0_0_24px_rgba(229,179,75,0.45)] transition-all flex items-center justify-center space-x-2 cursor-pointer order-1 sm:order-2"
                id="submit-mini-recall-btn"
              >
                <ShieldCheck className="w-4 h-4 text-[#E8BC57]" />
                <span>Submit Recall (+1 Day Streak)</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
