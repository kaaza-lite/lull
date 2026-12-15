import type { EmotionId } from './emotions';

/**
 * The words the app listens for. Everything happens in the browser: no AI and no
 * server. Edit freely, in English or Polish.
 *
 * How to write an entry:
 *  - Capitals, accents and apostrophes don't matter: "can't", "cant" and "Can't"
 *    are the same, and so are "boję" and "boje".
 *  - An entry matches whole words: "mad" won't match "made".
 *  - A * at the end matches any ending: "frustrat*" covers "frustrated" and
 *    "frustrating". It's very useful in Polish.
 */

/**
 * Serious distress. If any of these appears, no breathing starts and the support
 * message with helplines is shown instead. When unsure, add the phrase: showing
 * the message by mistake is far better than missing someone who needs it.
 */
export const distressPhrases: string[] = [
  // English
  'suicide',
  'suicidal',
  'kill myself',
  'killing myself',
  'end my life',
  'ending my life',
  'take my life',
  'taking my life',
  'end it all',
  'want to end it',
  'going to end it',
  'want to die',
  'wanna die',
  'ready to die',
  'going to die tonight',
  'dont want to wake up',
  'wish i could disappear forever',
  'wish i had never been born',
  'hang myself',
  'shoot myself',
  'jump off a bridge',
  'wish i was dead',
  'wish i were dead',
  'better off dead',
  'better off without me',
  'better of dead',
  'better of without me',
  'dont want to live',
  'dont want to be alive',
  'dont want to be here anymore',
  'dont want to exist',
  'no reason to live',
  'nothing to live for',
  'cant go on',
  'hurt myself',
  'hurting myself',
  'harm myself',
  'harming myself',
  'self harm',
  'selfharm',
  'cut myself',
  'cutting myself',
  'overdose',
  // Polish
  // Polish word order is free, so both orders are listed.
  'samobój*',
  'samobuj*',
  'smaobój*',
  'sambój*',
  'samobó*',
  'zabić się',
  'się zabić',
  'zabiję się',
  'się zabiję',
  'zabiłbym się',
  'zabiłabym się',
  'odebrać sobie życie',
  'odbiorę sobie życie',
  'życie sobie odbiorę',
  'skończyć ze sobą',
  'ze sobą skończyć',
  'skończę ze sobą',
  'ze sobą skończę',
  'nie chcę się obudzić',
  'chcę zniknąć na zawsze',
  'wszystkim będzie lepiej beze mnie',
  'zrobić sobie krzywdę',
  'zrobię sobie krzywdę',
  'zrobić sobie coś',
  'zrobię sobie coś',
  'skończyć z tym wszystkim',
  'chcę umrzeć',
  'chciałbym umrzeć',
  'chciałabym umrzeć',
  'wolałbym umrzeć',
  'wolałabym umrzeć',
  'nie chcę żyć',
  'nie chce mi się żyć',
  'nie chcę już żyć',
  'nie mam po co żyć',
  'nie ma po co żyć',
  'lepiej beze mnie',
  'lepiej byłoby beze mnie',
  'samookalecz*',
  'okaleczam się',
  'tnę się',
  'powieszę się',
  'się powieszę',
  'powiesić się',
  'się powiesić',
  'przedawkować',
  'przedawkuję',
];

/**
 * Other ways of writing the words in the distress phrases above, for typos, spelling
 * mistakes and slang. Only the distress check uses this list.
 *
 * Each word on the left also catches three kinds of slip by itself, with nothing to
 * add here: two letters swapped ("klil"), one letter missing ("kil", never the first
 * letter) and one letter doubled ("kiill"). Three or more of the same letter count as
 * two ("killlll"). Words are fixed one by one, so "kil myslef" works too.
 *
 * An alternative can be two words ("my self"), or stand for two words ("wanna").
 * A corrected word only matters if it completes a whole phrase from the list above,
 * so "kull" alone does nothing, but "kull myself" shows the support message.
 */
export const distressSpellings: Record<string, string[]> = {
  // English
  kill: ['klil', 'kil', 'kll', 'ikll', 'kiil', 'kikl', 'kilk', 'kull', 'kiol', 'keel', 'kilp'],
  killing: ['kiling', 'killin', 'klling', 'kilin', 'klilng', 'killng', 'killign', 'kulling'],
  myself: [
    'my self', 'myslef', 'mysefl', 'myslf', 'mysef', 'mself', 'meself', 'mysel', 'myselff', 'mysellf', 'mysekf', 'myseld',
    'mysrlf', 'myaelf', 'myswlf', 'mydelf', 'nyself', 'mtself', 'muself', 'maself', 'myselv',
  ],
  'kill myself': ['killmyself', 'kilmyself', 'klilmyself', 'kms', 'unalive myself', 'unalive my self'],
  'killing myself': ['killingmyself', 'unaliving myself'],
  suicide: [
    'sucide', 'suiside', 'suicde', 'sucicide', 'suicied', 'siucide', 'suicid', 'suecide', 'suacide', 'sooicide',
    'suiced', 'sewerslide', 'sewer slide',
  ],
  suicidal: ['sucidal', 'suisidal', 'suicdal', 'suicidle', 'suiciddal', 'suecidal'],
  die: ['dei', 'diee', 'diie', 'dy', 'dieee'],
  dead: ['ded', 'daed', 'dedd', 'deadd'],
  life: ['lfie', 'lief', 'lif', 'lyfe', 'liffe'],
  live: ['lvie', 'liv', 'lve', 'ilve', 'livee'],
  alive: ['alvie', 'aliv', 'alyve', 'allive'],
  exist: ['exsit', 'exsist', 'existt'],
  end: ['edn', 'nd', 'endd'],
  ending: ['endin', 'edning', 'endng'],
  take: ['tkae', 'tak', 'taek'],
  taking: ['takin', 'tkaing', 'takng'],
  hang: ['hnag', 'hagn', 'hanf', 'hangg'],
  shoot: ['sohot', 'shoto', 'shooot', 'shot'],
  hurt: ['hrut', 'hurtt', 'hurrt', 'hert', 'hirt', 'huert'],
  hurting: ['hurtin', 'hrting', 'huting', 'hrutng'],
  harm: ['hram', 'harn', 'hamr', 'hsrm'],
  harming: ['harmin', 'hraming', 'harmng'],
  cut: ['ctu', 'cutt', 'cuut'],
  cutting: ['cuting', 'cuttin', 'cuttng'],
  overdose: ['overdos', 'overdoze', 'ovrdose', 'overdsoe', 'ovedose'],
  want: ['wnat', 'wan', 'wnt', 'whant', 'wamt', 'wabt'],
  'want to': ['wanna', 'wana', 'wanan', 'wnana', 'wannna', 'wanne', 'wan2', 'want2', 'wamma', 'wanta'],
  'going to': ['gonna', 'gona', 'goin to', 'goona', 'gunna'],
  dont: ['do not', 'dnt', 'dotn', 'odnt', 'donot', 'doint', 'domt'],
  cant: ['cannot', 'can not', 'cnat', 'cnt', 'cvant'],
  wish: ['wsih', 'whish', 'wiish', 'wihs'],
  better: ['beter', 'bettr', 'betetr', 'bettter'],
  reason: ['raeson', 'reasn', 'resaon'],
  nothing: ['nothin', 'nuthin', 'notihng', 'nothng'],
  // Polish, written without accents
  zabic: ['zabci', 'zbaic', 'zabicc', 'zabijc'],
  zabije: ['zabjie', 'zabiej', 'zabij', 'zabijem', 'zabijee'],
  sie: ['sei', 'se', 'si', 'siem'],
  chce: ['hce', 'chcem', 'chec', 'cche', 'chcee'],
  umrzec: ['umzec', 'umrzc', 'umrec', 'urmzec', 'umzrec', 'umrzecc', 'umrze'],
  zyc: ['rzyc', 'zic', 'zy', 'zycc'],
  zycie: ['rzycie', 'zyice', 'zcyie', 'zyce', 'zyciee'],
  skonczyc: ['sknoczyc', 'skonczc', 'skoczyc', 'skonczycc'],
  skoncze: ['sknocze', 'skocze', 'skonce'],
  sobie: ['sbie', 'sobe', 'sobei', 'osbie', 'soie'],
  soba: ['sboa', 'sob', 'sobaa'],
  krzywde: ['krzwde', 'kszywde', 'krzywe', 'krzyde'],
  powiesic: ['powisic', 'poweisic', 'powiesicc'],
  powiesze: ['poweisze', 'powisze'],
  obudzic: ['obudic', 'obudzc', 'obudzicc'],
  przedawkowac: ['przedakowac', 'przedawkowc', 'pzedawkowac'],
  przedawkuje: ['przedakuje', 'przedawkje', 'pzedawkuje'],
};

/**
 * Real words that the automatic slips would otherwise treat as typos, and so would
 * show the support message for the wrong reason ("I don't want to lie").
 */
export const distressRealWords: string[] = [
  // English
  'lie', 'lied', 'dad', 'dye', 'ill', 'will', 'exit', 'sad', 'ant', 'hut', 'ham', 'hag', 'overdoes',
  // Polish
  'zbic', 'zbije', 'powiesz', 'powiesc',
];

/** Words that name a feeling directly. */
export const feelingWords: Record<EmotionId, string[]> = {
  anxious: [
    'anxious', 'anxiety', 'worried', 'worry', 'worrying', 'worries', 'nervous', 'scared', 'afraid', 'fear', 'fears',
    'frightened', 'uneasy', 'dread', 'dreading', 'what if', 'terrified',
    'boję się', 'boje sie', 'lęk', 'lęku', 'lęki', 'martwi*', 'niepok*', 'strach', 'obawiam się', 'nerwy', 'przeraż*',
  ],
  sad: [
    'sad', 'sadness', 'unhappy', 'depressed', 'depressing', 'feeling down', 'feel down', 'cry', 'crying', 'cried', 'tears',
    'lonely', 'alone', 'grief', 'grieving', 'heartbroken', 'hopeless', 'miserable', 'empty', 'i miss',
    'smut*', 'płacz*', 'płaczę', 'samotn*', 'tęskni*', 'przygnęb*', 'pusto', 'beznadziej*', 'przykro',
  ],
  angry: [
    'angry', 'anger', 'mad', 'pissed', 'pissed off', 'furious', 'rage', 'raging', 'annoyed', 'annoying', 'irritated',
    'frustrat*', 'fed up', 'hate', 'sick of', 'livid', 'outraged', 'resent*', 'fuck*', 'bullshit',
    'zły', 'zła', 'wściek*', 'wkurz*', 'wkurw*', 'irytuj*', 'zirytowan*', 'denerw*', 'nienawidz*', 'frustr*',
  ],
  restless: [
    'restless', 'cant sleep', 'cannot sleep', 'insomnia', 'sleepless', 'wide awake', 'still awake', 'tossing', 'fidget*',
    'cant relax', 'cant sit still', 'wired',
    'nie mogę spać', 'nie mogę zasnąć', 'nie śpię', 'bezsenn*', 'niespokojn*', 'nie mogę usiedzieć',
  ],
  overwhelmed: [
    'overwhelm*', 'too much', 'swamped', 'drowning', 'buried', 'cant cope', 'cant keep up', 'so much to do', 'burnt out',
    'burned out', 'burnout', 'exhausted', 'all at once',
    'przytłocz*', 'za dużo', 'nie wyrabiam', 'nie daję rady', 'wypalon*', 'wyczerpan*',
  ],
  tense: [
    'tense', 'tension', 'stress', 'stressed', 'stressful', 'tight', 'clenched', 'knots', 'on edge', 'wound up', 'headache',
    'spięt*', 'napięt*', 'napięci*', 'stres*', 'zestresowan*',
  ],
  panic: [
    'panic', 'panicking', 'panicked', 'cant breathe', 'cannot breathe', 'heart racing', 'heart is racing', 'heart pounding',
    'freaking out', 'losing it', 'losing control', 'dont know what to do',
    'panik*', 'nie mogę oddychać', 'serce wali', 'nie wiem co robić', 'tracę kontrolę',
  ],
};

/** Situations that usually bring certain feelings, even when no feeling is named. */
export const situations: { phrases: string[]; feelings: EmotionId[] }[] = [
  {
    // Something went wrong, or someone did you wrong.
    phrases: [
      'broke down', 'broken down', 'broke my', 'ruined', 'destroyed', 'ate my', 'stole', 'stolen', 'lied to me', 'cheated',
      'betrayed', 'unfair', 'zepsuł*', 'zepsut*', 'zniszczył*', 'ukradł*', 'okłamał*', 'zdradził*', 'niesprawiedliw*',
    ],
    feelings: ['angry'],
  },
  {
    // Money and work: the ground feels unsafe.
    phrases: [
      'cant pay', 'cannot pay', 'bills', 'debt', 'debts', 'rent', 'overdue', 'evicted', 'no money', 'fired', 'laid off',
      'lost my job', 'rachunki', 'rachunków', 'długi', 'dług', 'czynsz', 'nie mam pieniędzy', 'nie mam na', 'zwolnili*',
      'straciłem pracę', 'straciłam pracę', 'eksmisj*',
    ],
    feelings: ['anxious', 'panic'],
  },
  {
    // Something important is now harder to do.
    phrases: ['cant commute', 'cant get to work', 'cant make it', 'late for', 'nie dojadę', 'nie zdążę', 'spóźnię się'],
    feelings: ['anxious'],
  },
  {
    // Being judged, or running out of time.
    phrases: ['deadline*', 'exam', 'exams', 'interview', 'presentation', 'termin*', 'egzamin*', 'rozmowa kwalifikacyjna', 'prezentacj*'],
    feelings: ['anxious', 'tense'],
  },
  {
    // Loss.
    phrases: [
      'died', 'passed away', 'funeral', 'broke up', 'breakup', 'divorce', 'divorced', 'umarł*', 'zmarł*', 'pogrzeb', 'rozstani*',
      'rozwód', 'rozwodz*',
    ],
    feelings: ['sad'],
  },
];

/** Used when nothing above matches. The person can change it with one tap. */
export const fallbackFeelings: EmotionId[] = ['overwhelmed'];
