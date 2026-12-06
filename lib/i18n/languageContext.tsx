'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { PROJECT_TRANSLATIONS, type ExtendedTranslationKey } from './projectTranslations';
import { PAGE_TRANSLATIONS, type PageTranslationKey } from './pagesTranslations';

export type AppLanguage =
  | 'en'
  | 'hi'
  | 'kn'
  | 'nl'
  | 'es'
  | 'fr'
  | 'de'
  | 'ja'
  | 'ar'
  | 'ta'
  | 'te'
  | 'mr';

export interface LanguageConfig {
  code: AppLanguage;
  name: string;
  nativeName: string;
  flag: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES: LanguageConfig[] = [
  { code: 'en', name: 'English', nativeName: 'English', flag: '🇬🇧', dir: 'ltr' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳', dir: 'ltr' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', flag: '🇮🇳', dir: 'ltr' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', flag: '🇳🇱', dir: 'ltr' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', flag: '🇪🇸', dir: 'ltr' },
  { code: 'fr', name: 'French', nativeName: 'Français', flag: '🇫🇷', dir: 'ltr' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', flag: '🇩🇪', dir: 'ltr' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', flag: '🇯🇵', dir: 'ltr' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', flag: '🇦🇪', dir: 'rtl' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', flag: '🇮🇳', dir: 'ltr' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', flag: '🇮🇳', dir: 'ltr' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', flag: '🇮🇳', dir: 'ltr' },
];

export type BaseTranslationKey =
  | 'nav.terminal'
  | 'nav.charts'
  | 'nav.screener'
  | 'nav.fno'
  | 'nav.news'
  | 'nav.calendar'
  | 'nav.academy'
  | 'nav.pricing'
  | 'nav.blog'
  | 'nav.about'
  | 'account.signIn'
  | 'account.signOut'
  | 'account.billing'
  | 'account.plans'
  | 'account.delete'
  | 'account.settings'
  | 'account.language'
  | 'account.theme'
  | 'settings.title'
  | 'settings.subtitle'
  | 'settings.themeHeading'
  | 'settings.languageHeading'
  | 'settings.audioTitle'
  | 'settings.audioDesc'
  | 'settings.domTitle'
  | 'settings.domDesc'
  | 'notif.title'
  | 'notif.clearAll'
  | 'notif.empty';

export type TranslationKey = BaseTranslationKey | ExtendedTranslationKey | PageTranslationKey;

const TRANSLATIONS: Record<AppLanguage, Record<BaseTranslationKey, string>> = {
  en: {
    'nav.terminal': 'Terminal',
    'nav.charts': 'Charts',
    'nav.screener': 'Screener',
    'nav.fno': 'F&O Desk',
    'nav.news': 'News',
    'nav.calendar': 'Calendar',
    'nav.academy': 'Academy',
    'nav.pricing': 'Pricing',
    'nav.blog': 'Blog',
    'nav.about': 'About',
    'account.signIn': 'Sign In / Register',
    'account.signOut': 'Sign Out',
    'account.billing': 'Billing',
    'account.plans': 'Plans',
    'account.delete': 'Delete Personal Account',
    'account.settings': 'Settings',
    'account.language': 'Language',
    'account.theme': 'Theme',
    'settings.title': 'Settings',
    'settings.subtitle': 'Select institutional theme, language, telemetry feed and acoustic alerts',
    'settings.themeHeading': 'Institutional Theme',
    'settings.languageHeading': 'Interface Language (12 Languages)',
    'settings.audioTitle': 'Acoustic Telemetry Alerts',
    'settings.audioDesc': 'Real-time audio notification on institutional liquidity blocks & breakout sweeps',
    'settings.domTitle': 'Sub-Second Order Flow DOM',
    'settings.domDesc': 'Accelerate 60fps real-time limit orderbook depth streaming',
    'notif.title': 'Notification Center',
    'notif.clearAll': 'Clear All',
    'notif.empty': 'No notifications',
  },
  hi: {
    'nav.terminal': 'टर्मिनल',
    'nav.charts': 'चार्ट्स',
    'nav.screener': 'स्क्रीनर',
    'nav.fno': 'F&O डेस्क',
    'nav.news': 'समाचार',
    'nav.calendar': 'कैलेंडर',
    'nav.academy': 'अकादमी',
    'nav.pricing': 'मूल्य निर्धारण',
    'nav.blog': 'ब्लॉग',
    'nav.about': 'परिचय',
    'account.signIn': 'साइन इन / पंजीकरण',
    'account.signOut': 'साइन आउट',
    'account.billing': 'बिलिंग',
    'account.plans': 'प्लान्स',
    'account.delete': 'खाता हटाएं',
    'account.settings': 'सेटिंग्स',
    'account.language': 'भाषा',
    'account.theme': 'थीम',
    'settings.title': 'सेटिंग्स',
    'settings.subtitle': 'संस्थागत थीम, भाषा, टेलीमेट्री फ़ीड और ध्वनि अलर्ट चुनें',
    'settings.themeHeading': 'संस्थागत थीम',
    'settings.languageHeading': 'इंटरफ़ेस भाषा (12 भाषाएँ)',
    'settings.audioTitle': 'ध्वनि टेलीमेट्री अलर्ट',
    'settings.audioDesc': 'लिक्विडिटी ब्लॉक और ब्रेकआउट स्वीप पर रीयल-टाइम ऑडियो सूचना',
    'settings.domTitle': 'सब-सेकंड ऑर्डर फ़्लो DOM',
    'settings.domDesc': '60fps रीयल-टाइम ऑर्डरबुक डेप्थ स्ट्रीमिंग तेज़ करें',
    'notif.title': 'सूचना केंद्र',
    'notif.clearAll': 'सभी साफ़ करें',
    'notif.empty': 'कोई सूचना नहीं',
  },
  kn: {
    'nav.terminal': 'ಟರ್ಮಿನಲ್',
    'nav.charts': 'ಚಾರ್ಟ್‌ಗಳು',
    'nav.screener': 'ಸ್ಕ್ರೀನರ್',
    'nav.fno': 'F&O ಡೆಸ್ಕ್',
    'nav.news': 'ಸುದ್ದಿ',
    'nav.calendar': 'ಕ್ಯಾಲೆಂಡರ್',
    'nav.academy': 'ಅಕಾಡೆಮಿ',
    'nav.pricing': 'ಬೆಲೆಗಳು',
    'nav.blog': 'ಬ್ಲಾಗ್',
    'nav.about': 'ನಮ್ಮ ಬಗ್ಗೆ',
    'account.signIn': 'ಸೈನ್ ಇನ್ / ನೋಂದಣಿ',
    'account.signOut': 'ಸೈನ್ ಔಟ್',
    'account.billing': 'ಬಿಲ್ಲಿಂಗ್',
    'account.plans': 'ಯೋಜನೆಗಳು',
    'account.delete': 'ಖಾತೆ ಅಳಿಸಿ',
    'account.settings': 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
    'account.language': 'ಭಾಷೆ',
    'account.theme': 'ಥೀಮ್',
    'settings.title': 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
    'settings.subtitle': 'ಥೀಮ್, ಭಾಷೆ, ಟೆಲಿಮೆಟ್ರಿ ಫೀಡ್ ಮತ್ತು ಶಬ್ದ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    'settings.themeHeading': 'ಸಾಂಸ್ಥಿಕ ಥೀಮ್',
    'settings.languageHeading': 'ಇಂಟರ್‌ಫೇಸ್ ಭಾಷೆ (12 ಭಾಷೆಗಳು)',
    'settings.audioTitle': 'ಧ್ವನಿ ಟೆಲಿಮೆಟ್ರಿ ಎಚ್ಚರಿಕೆಗಳು',
    'settings.audioDesc': 'ಲಿಕ್ವಿಡಿಟಿ ಬ್ಲಾಕ್‌ಗಳು ಮತ್ತು ಬ್ರೇಕ್‌ಔಟ್‌ಗಳಲ್ಲಿ ತಕ್ಷಣದ ಆಡಿಯೋ ಸೂಚನೆ',
    'settings.domTitle': 'ಸಬ್-ಸೆಕೆಂಡ್ ಆರ್ಡರ್ ಫ್ಲೋ DOM',
    'settings.domDesc': '60fps ರಿಯಲ್-ಟೈಮ್ ಆರ್ಡರ್‌ಬುಕ್ ಸ್ಟ್ರೀಮಿಂಗ್ ವೇಗಗೊಳಿಸಿ',
    'notif.title': 'ಅಧಿಸೂಚನೆ ಕೇಂದ್ರ',
    'notif.clearAll': 'ಎಲ್ಲಾ ಅಳಿಸಿ',
    'notif.empty': 'ಯಾವುದೇ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ',
  },
  nl: {
    'nav.terminal': 'Terminal',
    'nav.charts': 'Grafieken',
    'nav.screener': 'Screener',
    'nav.fno': 'Opties & Fut.',
    'nav.news': 'Nieuws',
    'nav.calendar': 'Kalender',
    'nav.academy': 'Academie',
    'nav.pricing': 'Prijzen',
    'nav.blog': 'Blog',
    'nav.about': 'Over ons',
    'account.signIn': 'Inloggen / Registreren',
    'account.signOut': 'Uitloggen',
    'account.billing': 'Facturatie',
    'account.plans': 'Abonnementen',
    'account.delete': 'Account verwijderen',
    'account.settings': 'Instellingen',
    'account.language': 'Taal',
    'account.theme': 'Thema',
    'settings.title': 'Instellingen',
    'settings.subtitle': 'Kies thema, taal, telemetriefeed en geluidsmeldingen',
    'settings.themeHeading': 'Institutioneel Thema',
    'settings.languageHeading': 'Interfacetaal (12 Talen)',
    'settings.audioTitle': 'Akoestische Telemetrie-alerts',
    'settings.audioDesc': 'Realtime audiomelding bij liquiditeitsblokken en uitbraken',
    'settings.domTitle': 'Sub-seconde Order Flow DOM',
    'settings.domDesc': 'Versnel 60fps realtime orderboekdiepte-streaming',
    'notif.title': 'Meldingscentrum',
    'notif.clearAll': 'Alles wissen',
    'notif.empty': 'Geen meldingen',
  },
  es: {
    'nav.terminal': 'Terminal',
    'nav.charts': 'Gráficos',
    'nav.screener': 'Buscador',
    'nav.fno': 'Derivados',
    'nav.news': 'Noticias',
    'nav.calendar': 'Calendario',
    'nav.academy': 'Academia',
    'nav.pricing': 'Precios',
    'nav.blog': 'Blog',
    'nav.about': 'Acerca de',
    'account.signIn': 'Iniciar sesión',
    'account.signOut': 'Cerrar sesión',
    'account.billing': 'Facturación',
    'account.plans': 'Planes',
    'account.delete': 'Eliminar cuenta',
    'account.settings': 'Configuración',
    'account.language': 'Idioma',
    'account.theme': 'Tema',
    'settings.title': 'Configuración',
    'settings.subtitle': 'Selecciona tema, idioma, telemetría y alertas acústicas',
    'settings.themeHeading': 'Tema Institucional',
    'settings.languageHeading': 'Idioma de Interfaz (12 Idiomas)',
    'settings.audioTitle': 'Alertas Acústicas',
    'settings.audioDesc': 'Notificación de audio en tiempo real para liquidez y rupturas',
    'settings.domTitle': 'Order Flow DOM Sub-segundo',
    'settings.domDesc': 'Acelerar streaming de profundidad de mercado a 60fps',
    'notif.title': 'Centro de Notificaciones',
    'notif.clearAll': 'Limpiar todo',
    'notif.empty': 'Sin notificaciones',
  },
  fr: {
    'nav.terminal': 'Terminal',
    'nav.charts': 'Graphiques',
    'nav.screener': 'Screener',
    'nav.fno': 'Options & Fut.',
    'nav.news': 'Actualités',
    'nav.calendar': 'Calendrier',
    'nav.academy': 'Académie',
    'nav.pricing': 'Tarifs',
    'nav.blog': 'Blog',
    'nav.about': 'À propos',
    'account.signIn': 'Connexion / Inscription',
    'account.signOut': 'Déconnexion',
    'account.billing': 'Facturation',
    'account.plans': 'Forfaits',
    'account.delete': 'Supprimer le compte',
    'account.settings': 'Paramètres',
    'account.language': 'Langue',
    'account.theme': 'Thème',
    'settings.title': 'Paramètres',
    'settings.subtitle': 'Choisissez le thème, la langue, la télémétrie et les alertes',
    'settings.themeHeading': 'Thème Institutionnel',
    'settings.languageHeading': 'Langue de l’interface (12 Langues)',
    'settings.audioTitle': 'Alertes Acoustiques',
    'settings.audioDesc': 'Notification audio en temps réel sur les blocs de liquidité',
    'settings.domTitle': 'Flux d’Ordres DOM 60fps',
    'settings.domDesc': 'Accélérer le streaming du carnet d’ordres en temps réel',
    'notif.title': 'Centre de Notifications',
    'notif.clearAll': 'Tout effacer',
    'notif.empty': 'Aucune notification',
  },
  de: {
    'nav.terminal': 'Terminal',
    'nav.charts': 'Charts',
    'nav.screener': 'Screener',
    'nav.fno': 'Derivate',
    'nav.news': 'Nachrichten',
    'nav.calendar': 'Kalender',
    'nav.academy': 'Akademie',
    'nav.pricing': 'Preise',
    'nav.blog': 'Blog',
    'nav.about': 'Über uns',
    'account.signIn': 'Anmelden / Registrieren',
    'account.signOut': 'Abmelden',
    'account.billing': 'Abrechnung',
    'account.plans': 'Tarife',
    'account.delete': 'Konto löschen',
    'account.settings': 'Einstellungen',
    'account.language': 'Sprache',
    'account.theme': 'Design',
    'settings.title': 'Einstellungen',
    'settings.subtitle': 'Design, Sprache, Telemetrie-Feed und Audio-Alarme wählen',
    'settings.themeHeading': 'Institutionelles Design',
    'settings.languageHeading': 'Oberflächensprache (12 Sprachen)',
    'settings.audioTitle': 'Akustische Telemetrie-Alarme',
    'settings.audioDesc': 'Echtzeit-Audiohinweis bei Liquiditätsblöcken & Ausbrüchen',
    'settings.domTitle': 'Sub-Sekunden Order Flow DOM',
    'settings.domDesc': '60fps Echtzeit-Orderbuch-Streaming aktivieren',
    'notif.title': 'Benachrichtigungen',
    'notif.clearAll': 'Alle löschen',
    'notif.empty': 'Keine Benachrichtigungen',
  },
  ja: {
    'nav.terminal': 'ターミナル',
    'nav.charts': 'チャート',
    'nav.screener': 'スクリーナー',
    'nav.fno': '先物・OP',
    'nav.news': 'ニュース',
    'nav.calendar': '経済指標',
    'nav.academy': 'アカデミー',
    'nav.pricing': '料金プラン',
    'nav.blog': 'ブログ',
    'nav.about': '概要',
    'account.signIn': 'ログイン / 登録',
    'account.signOut': 'ログアウト',
    'account.billing': '請求管理',
    'account.plans': 'プラン',
    'account.delete': 'アカウント削除',
    'account.settings': '設定',
    'account.language': '言語',
    'account.theme': 'テーマ',
    'settings.title': '設定',
    'settings.subtitle': 'テーマ、言語、テレメトリ配信、音声アラートを設定',
    'settings.themeHeading': 'テーマ設定',
    'settings.languageHeading': '表示言語 (12言語)',
    'settings.audioTitle': '音声アラート通知',
    'settings.audioDesc': '流動性ブロックやブレイクアウト時のリアルタイム音声通知',
    'settings.domTitle': '超高速オーダーフロー DOM',
    'settings.domDesc': '60fpsリアルタイム板情報ストリーミングを高速化',
    'notif.title': '通知センター',
    'notif.clearAll': 'すべて消去',
    'notif.empty': '通知はありません',
  },
  ar: {
    'nav.terminal': 'المنصة',
    'nav.charts': 'الرسوم البيانية',
    'nav.screener': 'الماسح',
    'nav.fno': 'المشتقات',
    'nav.news': 'الأخبار',
    'nav.calendar': 'التقويم',
    'nav.academy': 'الأكاديمية',
    'nav.pricing': 'الأسعار',
    'nav.blog': 'المدونة',
    'nav.about': 'حول',
    'account.signIn': 'تسجيل الدخول / حساب جديد',
    'account.signOut': 'تسجيل الخروج',
    'account.billing': 'الفواتير',
    'account.plans': 'الباقات',
    'account.delete': 'حذف الحساب الشخصي',
    'account.settings': 'الإعدادات',
    'account.language': 'اللغة',
    'account.theme': 'المظهر',
    'settings.title': 'الإعدادات',
    'settings.subtitle': 'اختر المظهر واللغة وتدفق البيانات والتنبيهات الصوتية',
    'settings.themeHeading': 'المظهر المؤسسي',
    'settings.languageHeading': 'لغة الواجهة (12 لغة)',
    'settings.audioTitle': 'تنبيهات صوتية فورية',
    'settings.audioDesc': 'إشعار صوتي فوري عند مناطق السيولة والاختراقات',
    'settings.domTitle': 'تدفق الأوامر فائق السرعة DOM',
    'settings.domDesc': 'تسريع بث عمق دفتر الأوامر بسرعة 60 إطارًا',
    'notif.title': 'مركز الإشعارات',
    'notif.clearAll': 'مسح الكل',
    'notif.empty': 'لا توجد إشعارات',
  },
  ta: {
    'nav.terminal': 'டெர்மினல்',
    'nav.charts': 'விளக்கப்படம்',
    'nav.screener': 'ஸ்கிரீனர்',
    'nav.fno': 'F&O டெஸ்க்',
    'nav.news': 'செய்திகள்',
    'nav.calendar': 'நாள்காட்டி',
    'nav.academy': 'அகாடமி',
    'nav.pricing': 'விலை',
    'nav.blog': 'வலைப்பதிவு',
    'nav.about': 'எங்களைப் பற்றி',
    'account.signIn': 'உள்நுழை / பதிவு செய்',
    'account.signOut': 'வெளியேறு',
    'account.billing': 'பில்லிங்',
    'account.plans': 'திட்டங்கள்',
    'account.delete': 'கணக்கை நீக்கு',
    'account.settings': 'அமைப்புகள்',
    'account.language': 'மொழி',
    'account.theme': 'தீம்',
    'settings.title': 'அமைப்புகள்',
    'settings.subtitle': 'தீம், மொழி மற்றும் ஒலி எச்சரிக்கைகளைத் தேர்ந்தெடுக்கவும்',
    'settings.themeHeading': 'நிறுவன தீம்',
    'settings.languageHeading': 'இடைமுக மொழி (12 மொழிகள்)',
    'settings.audioTitle': 'ஒலி எச்சரிக்கைகள்',
    'settings.audioDesc': 'லிக்விடிட்டி பிளாக் மற்றும் பிரேக்அவுட்களில் உடனடி ஒலி அறிவிப்பு',
    'settings.domTitle': 'வேகமான ஆர்டர் ஃப்ளோ DOM',
    'settings.domDesc': '60fps நேரடி ஆர்டர்புக் ஸ்ட்ரீமிங்கை விரைவுபடுத்துங்கள்',
    'notif.title': 'அறிவிப்பு மையம்',
    'notif.clearAll': 'அனைத்தையும் அழி',
    'notif.empty': 'அறிவிப்புகள் இல்லை',
  },
  te: {
    'nav.terminal': 'టెర్మినల్',
    'nav.charts': 'చార్ట్‌లు',
    'nav.screener': 'స్క్రీనర్',
    'nav.fno': 'F&O డెస్క్',
    'nav.news': 'వార్తలు',
    'nav.calendar': 'క్యాలెండర్',
    'nav.academy': 'అకాడమీ',
    'nav.pricing': 'ధరలు',
    'nav.blog': 'బ్లాగ్',
    'nav.about': 'గురించి',
    'account.signIn': 'సైన్ ఇన్ / నమోదు',
    'account.signOut': 'సైన్ అవుట్',
    'account.billing': 'బిల్లింగ్',
    'account.plans': 'ప్లాన్లు',
    'account.delete': 'ఖాతాను తొలగించు',
    'account.settings': 'సెట్టింగ్‌లు',
    'account.language': 'భాష',
    'account.theme': 'థీమ్',
    'settings.title': 'సెట్టింగ్‌లు',
    'settings.subtitle': 'థీమ్, భాష, టెలిమెట్రీ మరియు ఆడియో అలర్ట్‌లను ఎంచుకోండి',
    'settings.themeHeading': 'సంస్థాగత థీమ్',
    'settings.languageHeading': 'ఇంటర్‌ఫేస్ భాష (12 భాషలు)',
    'settings.audioTitle': 'ఆడియో టెలిమెట్రీ అలర్ట్‌లు',
    'settings.audioDesc': 'లిక్విడిటీ బ్లాక్‌లు & బ్రేక్‌అవుట్‌లపై రియల్-టైమ్ ఆడియో నోటిఫికేషన్',
    'settings.domTitle': 'సబ్-సెకండ్ ఆర్డర్ ఫ్లో DOM',
    'settings.domDesc': '60fps రియల్-టైమ్ ఆర్డర్‌బుక్ స్ట్రీమింగ్ వేగవంతం చేయండి',
    'notif.title': 'నోటిఫికేషన్ కేంద్రం',
    'notif.clearAll': 'అన్నీ క్లియర్ చేయి',
    'notif.empty': 'నోటిఫికేషన్లు లేవు',
  },
  mr: {
    'nav.terminal': 'टर्मिनल',
    'nav.charts': 'चार्ट्स',
    'nav.screener': 'स्क्रीनर',
    'nav.fno': 'F&O डेस्क',
    'nav.news': 'बातम्या',
    'nav.calendar': 'कॅलेंडर',
    'nav.academy': 'अकादमी',
    'nav.pricing': 'किंमती',
    'nav.blog': 'ब्लॉग',
    'nav.about': 'माहिती',
    'account.signIn': 'साइन इन / नोंदणी',
    'account.signOut': 'साइन आउट',
    'account.billing': 'बिलिंग',
    'account.plans': 'प्लॅन्स',
    'account.delete': 'खाते हटवा',
    'account.settings': 'सेटिंग्ज',
    'account.language': 'भाषा',
    'account.theme': 'थीम',
    'settings.title': 'सेटिंग्ज',
    'settings.subtitle': 'थीम, भाषा, टेलीमेट्री फीड आणि ध्वनी अलर्ट निवडा',
    'settings.themeHeading': 'संस्थात्मक थीम',
    'settings.languageHeading': 'इंटरफेस भाषा (12 भाषा)',
    'settings.audioTitle': 'ध्वनी टेलीमेट्री अलर्ट',
    'settings.audioDesc': 'लिक्विडिटी ब्लॉक आणि ब्रेकआउटवर रिअल-टाइम ऑडिओ सूचना',
    'settings.domTitle': 'सब-सेकंद ऑर्डर फ्लो DOM',
    'settings.domDesc': '60fps रिअल-टाइम ऑर्डरबुक स्ट्रीमिंग वेगवान करा',
    'notif.title': 'सूचना केंद्र',
    'notif.clearAll': 'सर्व साफ करा',
    'notif.empty': 'कोणत्याही सूचना नाहीत',
  },
};

const LANGUAGE_STORAGE_KEY = 'mi007_active_language';

interface LanguageContextType {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  languages: LanguageConfig[];
  currentLanguageConfig: LanguageConfig;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

function isSupportedLanguage(val: unknown): val is AppLanguage {
  return typeof val === 'string' && SUPPORTED_LANGUAGES.some((l) => l.code === val);
}

function applyLanguageToDOM(lang: AppLanguage) {
  if (typeof document === 'undefined') return;
  const cfg = SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0];
  document.documentElement.setAttribute('lang', cfg.code);
  document.documentElement.setAttribute('dir', cfg.dir);
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>('en');

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;
    const initial: AppLanguage = isSupportedLanguage(saved) ? saved : 'en';
    setLanguageState(initial);
    applyLanguageToDOM(initial);

    const onStorage = (e: StorageEvent) => {
      if (e.key === LANGUAGE_STORAGE_KEY && isSupportedLanguage(e.newValue)) {
        setLanguageState(e.newValue);
        applyLanguageToDOM(e.newValue);
      }
    };
    const onHydrated = (e: Event) => {
      const next = (e as CustomEvent<{ language?: string }>).detail?.language;
      if (isSupportedLanguage(next)) {
        setLanguageState(next);
        applyLanguageToDOM(next);
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('mi007_language_hydrated', onHydrated);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('mi007_language_hydrated', onHydrated);
    };
  }, []);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
    if (typeof window !== 'undefined') {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
      applyLanguageToDOM(lang);
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey): string => {
      const base = TRANSLATIONS[language] as Record<string, string> | undefined;
      const ext = PROJECT_TRANSLATIONS[language] as Record<string, string> | undefined;
      const page = PAGE_TRANSLATIONS[language] as Record<string, string> | undefined;
      const enBase = TRANSLATIONS.en as Record<string, string>;
      const enExt = PROJECT_TRANSLATIONS.en as Record<string, string>;
      const enPage = PAGE_TRANSLATIONS.en as Record<string, string>;
      return base?.[key] || ext?.[key] || page?.[key] || enBase[key] || enExt[key] || enPage[key] || key;
    },
    [language]
  );

  const currentLanguageConfig =
    SUPPORTED_LANGUAGES.find((l) => l.code === language) || SUPPORTED_LANGUAGES[0];

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        languages: SUPPORTED_LANGUAGES,
        currentLanguageConfig,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
