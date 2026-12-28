import type { Person, WithContext, ProfilePage } from 'schema-dts';
import awards from '@/data/awards.json';
import contacts from '@/data/contacts.json';
import copy from '@/data/ai-page.json';
import languages from '@/data/languages.json';
import profile from '@/data/profile.json';

export const SITE = copy.siteUrl;
export const PERSON_ID = `${SITE}/#person`;

/** Who the site is about. Every page uses the same @id, so search engines read them as one person. */
export const person: Person = {
  '@type': 'Person',
  '@id': PERSON_ID,
  name: profile.fullName,
  alternateName: 'maxchu92',
  url: SITE,
  image: `${SITE}/images/profile_pic.jpg`,
  jobTitle: profile.position,
  worksFor: { '@type': 'Organization', name: profile.company },
  disambiguatingDescription: `Malaysian ${profile.position}`,
  description: profile.shortDescription,
  birthDate: profile.birthDate,
  nationality: 'Malaysian',
  knowsLanguage: languages,
  knowsAbout: copy.seo.knowsAbout,
  award: awards.map((a) => `${a.position}, ${a.event}`),
  sameAs: contacts
    .filter((c) => ['linkedin', 'github', 'instagram', 'facebook'].includes(c.key))
    .map((c) => c.url),
};

export const profilePage = (path: string, name: string, description: string): WithContext<ProfilePage> => ({
  '@context': 'https://schema.org',
  '@type': 'ProfilePage',
  url: `${SITE}${path}`,
  name,
  description,
  inLanguage: 'en',
  isPartOf: { '@type': 'WebSite', name: copy.seo.siteName, url: SITE },
  mainEntity: person,
});
