import { Text, View } from 'react-native'
import { AccountPage, accountStyles } from '../components/account/AccountUI'
import { ui } from '../components/booking/BookingUI'
import { useAppLanguage } from '../lib/app-language'
import { space } from '../lib/theme'

const sections = [
  {
    title: 'How to enter',
    paragraphs: [
      'Book a service priced at QAR 20 or more in the Helpy app. Every QAR 20 of qualifying spend earns one voucher for the draw.',
      'Entries carry through the final draw. Refunded amounts are deducted from qualifying spend.',
    ],
  },
  {
    title: 'Giveaway dates',
    paragraphs: [
      'Entries are earned from 1 to 30 December 2026, Qatar time. The giveaway announcements are on 7, 14 and 31 December. The final draw is on 31 December.',
      'The draws are digital. Helpy announces winners on its official social channels and contacts them privately.',
    ],
  },
  {
    title: 'Sponsor and licence',
    paragraphs: [
      'Helpy Website Services LLC sponsors and runs this promotion in Qatar under Ministry of Commerce and Industry licence RAF-00134547.',
      'Apple is not a sponsor and is not involved in this promotion.',
    ],
  },
]

export default function GiveawayRulesScreen() {
  const { t } = useAppLanguage()

  return (
    <AccountPage title="Official rules">
      <Text accessibilityRole="header" style={ui.title}>{t('31 Days, 31 Gifts')}</Text>
      {sections.map(section => (
        <View key={section.title} style={{ gap: space.xs }}>
          <Text accessibilityRole="header" style={accountStyles.sectionTitle}>{t(section.title)}</Text>
          {section.paragraphs.map(paragraph => <Text key={paragraph} style={ui.copy}>{t(paragraph)}</Text>)}
        </View>
      ))}
    </AccountPage>
  )
}
