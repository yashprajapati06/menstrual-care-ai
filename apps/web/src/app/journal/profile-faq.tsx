import { useJournalText } from './language';

export function ProfileFaq() {
  const t = useJournalText();
  const answers = [
    {
      key: 'cycle',
      question: t('How is my next period estimated?', 'अगले पीरियड का अनुमान कैसे लगाया जाता है?'),
      answer: t('The journal uses the gaps between your saved period starts. It needs at least four start dates and shows a planning range when recent gaps are similar enough. If the gaps vary too much or the range has passed, it explains why the estimate is unavailable.',
        'जर्नल सेव की गई पीरियड शुरू होने की तारीखों के बीच का अंतर देखता है। कम से कम चार तारीखें चाहिए। हाल के अंतर काफ़ी समान हों तो संभावित तारीखों की रेंज दिखती है। अंतर बहुत बदलें या रेंज बीत जाए तो जर्नल वजह बताता है।'),
      href: '#cycle-calendar',
      label: t('Open Calendar', 'कैलेंडर खोलें'),
    },
    {
      key: 'privacy',
      question: t('Who can see my journal?', 'मेरा जर्नल कौन देख सकता है?'),
      answer: t('Your records are available after signing in to your account. Discreet mode hides saved details on Today in this browser. Anyone with an active consultation share link can download that copy until the link expires or you revoke it.',
        'अपने अकाउंट में लॉग इन करके आप रिकॉर्ड देख सकते हैं। गोपनीय मोड इस ब्राउज़र की आज वाली स्क्रीन पर सेव की गई जानकारी छिपाता है। जिस व्यक्ति के पास सक्रिय रिपोर्ट लिंक है, वह लिंक की अवधि खत्म होने या आपके रद्द करने तक उसकी कॉपी डाउनलोड कर सकता है।'),
      href: '#privacy-settings',
      label: t('Open Privacy', 'गोपनीयता सेटिंग्स खोलें'),
    },
    {
      key: 'backup',
      question: t('How can I back up my data?', 'मैं अपने डेटा का बैकअप कैसे रखूँ?'),
      answer: t('In Privacy, choose Download my data to keep a PDF copy of your records. Restoring the app’s records requires a separate local database backup managed by the project administrator.',
        'गोपनीयता सेटिंग्स में Download my data चुनकर अपने रिकॉर्ड की PDF कॉपी रखें। ऐप में रिकॉर्ड वापस लाने के लिए प्रोजेक्ट एडमिन द्वारा रखा गया अलग स्थानीय डेटाबेस बैकअप चाहिए।'),
      href: '#privacy-settings',
      label: t('Go to data download', 'डेटा डाउनलोड पर जाएँ'),
    },
  ];

  return (
    <section id="profile-faq" className="journal-card profile-card profile-faq" aria-labelledby="profile-faq-heading">
      <h2 id="profile-faq-heading">{t('Help & FAQ', 'मदद और आम सवाल')}</h2>
      {answers.map(({ key, question, answer, href, label }) => (
        <details key={key} name="profile-answers">
          <summary>{question}<span aria-hidden="true" /></summary>
          <div className="profile-faq-answer">
            <p>{answer}</p>
            <a className="text-link" href={href}>{label}</a>
          </div>
        </details>
      ))}
    </section>
  );
}
