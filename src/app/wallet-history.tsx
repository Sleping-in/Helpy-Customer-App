import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import { AccountLoading, AccountNotice, AccountPage, accountStyles } from '../components/account/AccountUI'
import { useAppLanguage } from '../lib/app-language'
import { getWalletHistory, HelpyApiError } from '../lib/helpy-api'
import { colors, radius, space } from '../lib/theme'
import { useAccountData } from '../lib/use-account-data'

export default function WalletHistoryScreen() {
  const { t } = useAppLanguage()
  const { data, error, loading, refreshing, load } = useAccountData(getWalletHistory)
  const signIn = error instanceof HelpyApiError && error.status === 401

  return <AccountPage title={t('Wallet history')} refreshing={refreshing} onRefresh={() => void load(true)}>
    {loading ? <AccountLoading /> : error ? <AccountNotice icon={signIn ? 'person-outline' : 'cloud-offline-outline'}
      title={t(signIn ? 'Sign in to see wallet history' : 'Couldn’t load wallet history')}
      action={t(signIn ? 'Sign in' : 'Try again')} onPress={signIn ? () => router.push('/sign-in') : () => void load()} />
      : data?.length ? <View style={accountStyles.group}>
        {data.map((item, index) => {
          const credit = item.type === 'credit'
          const label = item.description || t(credit ? 'Wallet credit' : 'Wallet debit')
          return <View key={item.id}>
            {index > 0 ? <View style={accountStyles.divider} /> : null}
            <View style={styles.row}>
              <View style={[styles.icon, credit && styles.creditIcon]}>
                <Ionicons name={credit ? 'arrow-down-outline' : 'arrow-up-outline'} size={20}
                  color={credit ? '#167347' : colors.ink} accessible={false} />
              </View>
              <View style={styles.copy}>
                <Text style={styles.title}>{label}</Text>
                {item.date && item.date !== '-' ? <Text style={styles.date}>{item.date}</Text> : null}
              </View>
              <Text style={[styles.amount, credit && styles.credit]}>
                {credit ? '+' : '−'} QAR {item.amount.toFixed(2)}
              </Text>
            </View>
          </View>
        })}
      </View> : <AccountNotice icon="wallet-outline" title={t('No wallet transactions yet')} />}
  </AccountPage>
}

const styles = StyleSheet.create({
  row: { minHeight: 72, padding: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.imageFallback,
    alignItems: 'center', justifyContent: 'center' },
  creditIcon: { backgroundColor: '#e6f6ec' },
  copy: { flex: 1, minWidth: 0, gap: space.xs },
  title: { color: colors.ink, fontWeight: '700', fontSize: 15 },
  date: { color: colors.muted, fontSize: 12 },
  amount: { color: colors.ink, writingDirection: 'ltr', fontWeight: '800', fontVariant: ['tabular-nums'] },
  credit: { color: '#167347' },
})
