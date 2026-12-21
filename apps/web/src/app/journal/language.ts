import { createContext, useContext } from 'react';

export type Language = 'en' | 'hi';
export const JournalLanguage = createContext<Language>('en');

export function useJournalText() {
  const language = useContext(JournalLanguage);
  return (english: string, hindi: string) => language === 'hi' ? hindi : english;
}
