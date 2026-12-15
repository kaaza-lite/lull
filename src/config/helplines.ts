/**
 * Who the support message points to, by country. To add a country, add a list here
 * and its time zones below. Please check numbers with the operator before publishing.
 *
 * Poland last checked 4 November 2026:
 *   116 123 at 116sos.pl. 800 70 2222 and 116 111 at gov.pl/web/zdrowie/pomoc-psychologiczna.
 */
export interface Helpline {
  name: string;
  detail: string;
  /** A phone number to dial, or a web address. */
  phone?: string;
  url?: string;
}

export interface CountryHelp {
  lines: Helpline[];
  emergency: string;
}

export const helplines: Record<'PL' | 'other', CountryHelp> = {
  PL: {
    emergency: '112',
    lines: [
      { name: '116 123', phone: '116123', detail: 'Emotional support for adults. Free and anonymous, 24 hours a day.' },
      { name: '800 70 2222', phone: '800702222', detail: 'Support centre for adults in crisis. Free, 24 hours a day.' },
      { name: '116 111', phone: '116111', detail: 'For children and young people. Free, 24 hours a day.' },
      { name: '116sos.pl', url: 'https://116sos.pl', detail: 'Online chat. If talking feels too hard, you can write instead.' },
    ],
  },
  other: {
    emergency: '112 (Europe) or your local emergency number',
    lines: [
      { name: 'Find a Helpline', url: 'https://findahelpline.com', detail: 'Free, confidential support, in your country.' },
    ],
  },
};

/** Works out the country on this device only. Nothing is sent anywhere. */
export function helpForThisDevice(): CountryHelp {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const speaksPolish = navigator.languages?.some((language) => /^pl\b/i.test(language));
  return zone === 'Europe/Warsaw' || speaksPolish ? helplines.PL : helplines.other;
}
