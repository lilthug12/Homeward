import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  StatusBar,
  Switch,
  TextInput,
  Share,
  Alert,
  Linking,
  AppState,
  Platform,
  useColorScheme,
} from 'react-native';
import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';

const LIGHT = {
  background: '#F3F1EC',
  surface: '#FFFFFF',
  text: '#14201B',
  muted: '#66736C',
  blue: '#0F6B4F',
  blueDark: '#0A4A37',
  blueSoft: '#E2F2EC',
  green: '#14896A',
  greenSoft: '#E2F2EC',
  border: '#E4E1D9',
  input: '#F4F6F5',
};
const DARK = {
  background: '#121212',
  surface: '#1A1A1A',
  text: '#FFFFFF',
  muted: '#B4C0B8',
  blue: '#63C49A',
  blueDark: '#14896A',
  blueSoft: '#263D33',
  green: '#121212',
  greenSoft: '#1A1A1A',
  border: '#3B5147',
  input: '#1A2A23',
};

const COUNTRIES = [
  { code: 'KE', name: 'Kenya', currency: 'KES', flag: '🇰🇪', rate: '128.60' },
  { code: 'NG', name: 'Nigeria', currency: 'NGN', flag: '🇳🇬', rate: '1535.18' },
  { code: 'GH', name: 'Ghana', currency: 'GHS', flag: '🇬🇭', rate: '15.53' },
  { code: 'TZ', name: 'Tanzania', currency: 'TZS', flag: '🇹🇿', rate: '2,610.00' },
  { code: 'RW', name: 'Rwanda', currency: 'RWF', flag: '🇷🇼', rate: '1,375.00' },
  { code: 'CD', name: 'DR Congo', currency: 'CDF', flag: '🇨🇩', rate: '2,850.00' },
  { code: 'ZM', name: 'Zambia', currency: 'ZMW', flag: '🇿🇲', rate: '27.40' },
  { code: 'PH', name: 'Philippines', currency: 'PHP', flag: '🇵🇭', rate: '57.92' },
  { code: 'MX', name: 'Mexico', currency: 'MXN', flag: '🇲🇽', rate: '19.71' },
];

const RECIPIENTS = [
  { initials: 'JM', name: 'James Mwangi', relation: 'Friend', country: 'KE', tint: '#E2F2EC', ink: '#0F6B4F' },
  { initials: 'SO', name: 'Sarah Okafor', relation: 'Family', country: 'NG', tint: '#FFF0E8', ink: '#B76536' },
];

const DEMO_ACTIVITY = [
  { initials: 'JM', name: 'James Mwangi', country: 'Kenya', amount: '$50.00', ref: 'DEMO-1001', tint: '#E2F2EC', ink: '#0F6B4F' },
  { initials: 'SO', name: 'Sarah Okafor', country: 'Nigeria', amount: '$35.00', ref: 'DEMO-1002', tint: '#FFF0E8', ink: '#B76536' },
];

type Tab = 'Home' | 'Activity' | 'Send' | 'Recipients' | 'Account';
type Appearance = 'light' | 'dark';
type RateAlert = { country: string; target: string };

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('Home');
  const [profileCountryOpen, setProfileCountryOpen] = useState(false);
  const systemTheme = useColorScheme();
  const [appearance, setAppearance] = useState<Appearance>('light');
  const [faceIdEnabled, setFaceIdEnabled] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [defaultCountry, setDefaultCountry] = useState('KE');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [rateAlerts, setRateAlerts] = useState<RateAlert[]>([]);
  const [rateAlertCountry, setRateAlertCountry] = useState('KE');
  const [rateAlertTarget, setRateAlertTarget] = useState('');
  const [recipientSearch, setRecipientSearch] = useState('');

  useEffect(() => {
    const loadPreferences = async () => {
      try {
        const [savedAppearance, savedFaceId, savedCountry, savedNotifications, savedAlerts] =
          await Promise.all([
            AsyncStorage.getItem('homeward.appearance'),
            AsyncStorage.getItem('homeward.faceIdEnabled'),
            AsyncStorage.getItem('homeward.defaultCountry'),
            AsyncStorage.getItem('homeward.notificationsEnabled'),
            AsyncStorage.getItem('homeward.rateAlerts'),
          ]);
        if (savedAppearance === 'light' || savedAppearance === 'dark') {
          setAppearance(savedAppearance);
        }
        if (savedCountry && COUNTRIES.some((country) => country.code === savedCountry)) {
          setDefaultCountry(savedCountry);
        }
        if (savedNotifications === 'false') setNotificationsEnabled(false);
        if (savedAlerts) {
          try {
            const parsed = JSON.parse(savedAlerts);
            if (Array.isArray(parsed)) setRateAlerts(parsed);
          } catch {
            console.log('Could not parse saved demo rate alerts.');
          }
        }
        if (savedFaceId === 'true') {
          setFaceIdEnabled(true);
          setIsLocked(true);
        }
      } catch (error) {
        console.log('Could not load Homeward preferences:', error);
      } finally {
        setPreferencesLoaded(true);
      }
    };
    loadPreferences();
  }, []);

  const isDark = appearance === 'dark';
  const C = isDark ? DARK : LIGHT;
  const destination = COUNTRIES.find((country) => country.code === defaultCountry) ?? COUNTRIES[0];
  const estimatedReceive = (100 * Number(destination.rate.replace(/,/g, ''))).toLocaleString('en-US', { maximumFractionDigits: 0 });

  const saveAppearance = async (value: Appearance) => {
    setAppearance(value);
    try { await AsyncStorage.setItem('homeward.appearance', value); }
    catch (error) { console.log('Could not save appearance:', error); }
  };
  const saveDefaultCountry = async (value: string) => {
    setDefaultCountry(value);
    try { await AsyncStorage.setItem('homeward.defaultCountry', value); }
    catch (error) { console.log('Could not save destination:', error); }
  };
  const saveNotifications = async (value: boolean) => {
    setNotificationsEnabled(value);
    try { await AsyncStorage.setItem('homeward.notificationsEnabled', String(value)); }
    catch (error) { console.log('Could not save notification preference:', error); }
  };
  const addRateAlert = async () => {
    const target = Number(rateAlertTarget);
    if (!Number.isFinite(target) || target <= 0) {
      Alert.alert('Enter a target rate', 'Use a number greater than zero.');
      return;
    }
    const updated = [...rateAlerts, { country: rateAlertCountry, target: target.toString() }];
    setRateAlerts(updated);
    setRateAlertTarget('');
    try {
      await AsyncStorage.setItem('homeward.rateAlerts', JSON.stringify(updated));
      Alert.alert('Demo alert saved', 'Saved on this device only. Live exchange rates are not monitored and no notification is sent.');
    } catch (error) { console.log('Could not save demo alert:', error); }
  };
  const removeRateAlert = async (index: number) => {
    const updated = rateAlerts.filter((_, i) => i !== index);
    setRateAlerts(updated);
    try { await AsyncStorage.setItem('homeward.rateAlerts', JSON.stringify(updated)); }
    catch (error) { console.log('Could not update demo alerts:', error); }
  };
  const showSignOutInfo = () => Alert.alert(
    'Sign out unavailable',
    'This mobile preview has no connected sign-in session, so there is no active account session to sign out of.'
  );

  const enableFaceId = async () => {
    try {
      const hardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
      const faceAvailable = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
      if (!hardware || !enrolled || !faceAvailable) {
        Alert.alert('Face ID unavailable', 'Set up Face ID on your iPhone before enabling this feature.');
        return;
      }
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Enable Face ID for Homeward',
        disableDeviceFallback: true,
      });
      if (result.success) {
        await AsyncStorage.setItem('homeward.faceIdEnabled', 'true');
        setFaceIdEnabled(true);
        Alert.alert('Face ID enabled', 'Homeward app unlock is now enabled on this device.');
      }
    } catch (error) {
      Alert.alert('Face ID error', 'Could not enable Face ID.');
      console.log(error);
    }
  };
  const disableFaceId = async () => {
    try { await AsyncStorage.setItem('homeward.faceIdEnabled', 'false'); }
    catch (error) { console.log('Could not update Face ID preference:', error); }
    setFaceIdEnabled(false);
    setIsLocked(false);
  };

  useEffect(() => {
    if (!preferencesLoaded || !faceIdEnabled) return;
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (previousState === 'active' && (nextState === 'inactive' || nextState === 'background')) {
        setIsLocked(true);
      }
      previousState = nextState;
    });
    return () => subscription.remove();
  }, [faceIdEnabled, preferencesLoaded]);

  const unlockWithFaceId = async () => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Homeward',
        disableDeviceFallback: true,
      });
      if (result.success) setIsLocked(false);
    } catch (error) {
      console.log('Face ID unlock failed:', error);
      Alert.alert('Authentication failed', 'Please try again.');
    }
  };

  const goTo = (tab: Tab) => setActiveTab(tab);
  const showDemoInfo = (title: string, message: string) => Alert.alert(title, message);

  if (!preferencesLoaded) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: C.background }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <View style={[styles.brandMark, { backgroundColor: C.blue }]}><Text style={styles.brandMarkText}>H</Text></View>
        <Text style={[styles.loadingTitle, { color: C.text }]}>Homeward</Text>
        <Text style={[styles.bodyMuted, { color: C.muted }]}>Loading your preferences…</Text>
      </SafeAreaView>
    );
  }

  if (isLocked && faceIdEnabled) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: C.background, padding: 28 }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <View style={[styles.lockIcon, { backgroundColor: C.blueSoft }]}><Text style={{ fontSize: 34 }}>⌑</Text></View>
        <Text style={[styles.lockTitle, { color: C.text }]}>Homeward is locked</Text>
        <Text style={[styles.bodyMuted, { color: C.muted, textAlign: 'center', lineHeight: 21 }]}>Authenticate to open your Homeward demo app.</Text>
        <TouchableOpacity onPress={unlockWithFaceId} style={[styles.primaryButton, { backgroundColor: C.blue, marginTop: 26, paddingHorizontal: 28 }]}>
          <Text style={styles.primaryButtonText}>Unlock with Face ID</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const filteredRecipients = RECIPIENTS.filter((person) =>
    `${person.name} ${person.relation} ${person.country}`.toLowerCase().includes(recipientSearch.toLowerCase())
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: C.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      {activeTab === 'Account' ? (
        <View style={[styles.header, { backgroundColor: C.surface, borderBottomColor: C.border }]}>
          <TouchableOpacity onPress={() => setActiveTab('Home')} style={[styles.headerAvatar, { backgroundColor: C.blueSoft }]}>
            <Text style={[styles.headerAvatarText, { color: C.blue, fontSize: 25 }]}>‹</Text>
          </TouchableOpacity>
          <View style={styles.brandTextWrap}>
            <Text style={[styles.brandName, { color: C.text }]}>Profile</Text>
            <Text style={[styles.brandCaption, { color: C.muted }]}>SETTINGS & PREFERENCES</Text>
          </View>
          <View style={{ width: 39 }} />
        </View>
      ) : (
        <View style={[styles.header, { backgroundColor: C.surface, borderBottomColor: C.border }]}>
          <View style={[styles.brandMark, { backgroundColor: C.blue }]}><Text style={styles.brandMarkText}>H</Text></View>
          <View style={styles.brandTextWrap}>
            <Text style={[styles.brandName, { color: C.text }]}>homeward</Text>
            <Text style={[styles.brandCaption, { color: C.muted }]}>MOVING PEOPLE CLOSER</Text>
          </View>
          <TouchableOpacity
            onPress={() => setActiveTab('Account')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={[styles.headerAvatar, { backgroundColor: C.blueSoft }]}
          >
            <Text style={[styles.headerAvatarText, { color: C.blue }]}>A</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView key={activeTab} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {activeTab === 'Home' && (
          <>
            <View style={styles.homeGreeting}>
              <Text style={[styles.eyebrow, { color: C.blue }]}>YOUR MONEY, YOUR PEOPLE</Text>
              <Text style={[styles.pageTitle, { color: C.text }]}>Welcome home.</Text>
              <Text style={[styles.subtitle, { color: C.muted }]}>A simpler way to stay close across borders.</Text>
            </View>
            <View style={[styles.demoStrip, { backgroundColor: C.blueSoft }]}>
              <View style={[styles.demoDot, { backgroundColor: C.blue }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.demoStripTitle, { color: C.text }]}>You're exploring demo mode</Text>
                <Text style={[styles.demoStripText, { color: C.muted }]}>Fictional examples only · No money moves</Text>
              </View>
              <Text style={[styles.demoTag, { color: C.blue }]}>DEMO</Text>
            </View>

            <View style={[styles.rateCard, { backgroundColor: C.surface, borderColor: C.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardKicker, { color: C.muted }]}>EXAMPLE EXCHANGE RATE</Text>
                <View style={[styles.livePill, { backgroundColor: C.greenSoft }]}><Text style={[styles.livePillText, { color: C.text }]}>ILLUSTRATIVE</Text></View>
              </View>
              <View style={[styles.rateCountryRow, { marginTop: 18 }]}>
                <View style={styles.rateSide}>
                  <Text style={[styles.rateCurrency, { color: C.text }]}>USD</Text>
                  <Text style={[styles.rateSmall, { color: C.muted }]}>You send</Text>
                </View>
                <View style={[styles.rateArrowCircle, { backgroundColor: C.blueSoft }]}><Text style={{ color: C.blue, fontSize: 21, fontWeight: '800' }}>→</Text></View>
                <View style={[styles.rateSide, { alignItems: 'flex-end' }]}>
                  <Text style={[styles.rateCurrency, { color: C.text }]}>{destination.currency}</Text>
                  <Text style={[styles.rateSmall, { color: C.muted }]}>{destination.flag} {destination.name}</Text>
                </View>
              </View>
              <Text style={[styles.rateBig, { color: C.text }]}>1 USD = {destination.rate} {destination.currency}</Text>
              <Text style={[styles.rateFootnote, { color: C.muted }]}>Sample rate for interface preview. Not a live quote.</Text>
              <TouchableOpacity onPress={() => goTo('Send')} style={[styles.primaryButton, { backgroundColor: C.blue, marginTop: 20 }]}>
                <Text style={styles.primaryButtonText}>Explore a demo transfer</Text><Text style={styles.buttonArrow}>→</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.sectionHeading}>
              <Text style={[styles.sectionTitle, { color: C.text }]}>Quick actions</Text>
            </View>
            <View style={styles.quickGrid}>
              <TouchableOpacity onPress={() => goTo('Send')} style={[styles.quickCard, { backgroundColor: C.surface, borderColor: C.border }]}>
                <View style={[styles.quickIcon, { backgroundColor: C.blueSoft }]}><Text style={{ color: C.blue, fontSize: 22 }}>↗</Text></View>
                <Text style={[styles.quickTitle, { color: C.text }]}>Send money</Text>
                <Text style={[styles.quickSub, { color: C.muted }]}>Explore the flow</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => goTo('Recipients')} style={[styles.quickCard, { backgroundColor: C.surface, borderColor: C.border }]}>
                <View style={[styles.quickIcon, { backgroundColor: C.greenSoft }]}><Text style={{ color: C.text, fontSize: 21 }}>♧</Text></View>
                <Text style={[styles.quickTitle, { color: C.text }]}>Recipients</Text>
                <Text style={[styles.quickSub, { color: C.muted }]}>View your people</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.sectionHeading}>
              <Text style={[styles.sectionTitle, { color: C.text }]}>Your people</Text>
              <TouchableOpacity onPress={() => goTo('Recipients')}><Text style={[styles.linkText, { color: C.blue }]}>See all</Text></TouchableOpacity>
            </View>
            <View style={[styles.listCard, { backgroundColor: C.surface, borderColor: C.border }]}>
              {RECIPIENTS.map((person, index) => {
                const country = COUNTRIES.find((item) => item.code === person.country)!;
                return (
                  <TouchableOpacity key={person.name} onPress={() => goTo('Recipients')} style={[styles.personRow, index > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}>
                    <View style={[styles.personAvatar, { backgroundColor: person.tint }]}><Text style={[styles.personInitial, { color: person.ink }]}>{person.initials}</Text></View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={[styles.personName, { color: C.text }]}>{person.name}</Text>
                      <Text style={[styles.personDetail, { color: C.muted }]}>{country.name} · {person.relation}</Text>
                    </View>
                    <Text style={{ fontSize: 22 }}>{country.flag}</Text>
                    <Text style={[styles.chevron, { color: C.muted }]}>›</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={[styles.notice, { backgroundColor: C.greenSoft }]}>
              <Text style={[styles.noticeTitle, { color: C.text }]}>Made for connection</Text>
              <Text style={[styles.noticeText, { color: C.muted }]}>Homeward is a fictional product preview. All displayed rates, amounts and records are examples.</Text>
            </View>
          </>
        )}

        {activeTab === 'Send' && (
          <>
            <Text style={[styles.eyebrow, { color: C.blue }]}>SEND EXPERIENCE</Text>
            <Text style={[styles.pageTitle, { color: C.text }]}>Explore a transfer</Text>
            <Text style={[styles.subtitle, { color: C.muted }]}>See how a simple sending experience could look.</Text>
            <View style={[styles.demoStrip, { backgroundColor: C.blueSoft, marginTop: 20 }]}>
              <View style={[styles.demoDot, { backgroundColor: C.blue }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.demoStripTitle, { color: C.text }]}>Fictional preview only</Text>
                <Text style={[styles.demoStripText, { color: C.muted }]}>No payment details or real transfer are requested.</Text>
              </View>
              <Text style={[styles.demoTag, { color: C.blue }]}>DEMO</Text>
            </View>
            <View style={[styles.sendCard, { backgroundColor: C.surface, borderColor: C.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, { color: C.text }]}>Transfer estimate</Text>
                <Text style={[styles.demoTag, { color: C.blue }]}>EXAMPLE</Text>
              </View>
              <View style={[styles.amountPanel, { backgroundColor: C.input, borderColor: C.border, marginTop: 18 }]}>
                <View>
                  <Text style={[styles.fieldLabel, { color: C.muted }]}>YOU SEND</Text>
                  <Text style={[styles.amountLarge, { color: C.text }]}>$100.00</Text>
                </View>
                <View style={[styles.currencyChip, { backgroundColor: C.surface }]}><Text style={[styles.currencyChipText, { color: C.text }]}>🇺🇸 USD</Text></View>
              </View>
              <View style={styles.swapRow}><View style={[styles.swapLine, { backgroundColor: C.border }]} /><View style={[styles.swapCircle, { backgroundColor: C.blueSoft }]}><Text style={{ color: C.blue, fontSize: 18 }}>↓</Text></View><View style={[styles.swapLine, { backgroundColor: C.border }]} /></View>
              <View style={[styles.amountPanel, { backgroundColor: C.input, borderColor: C.border }]}>
                <View>
                  <Text style={[styles.fieldLabel, { color: C.muted }]}>THEY RECEIVE</Text>
                  <Text style={[styles.amountLarge, { color: C.text }]}>{destination.currency} {estimatedReceive}</Text>
                </View>
                <View style={[styles.currencyChip, { backgroundColor: C.surface }]}><Text style={[styles.currencyChipText, { color: C.text }]}>🇰🇪 KES</Text></View>
              </View>
              <View style={[styles.detailRow, { borderBottomColor: C.border }]}>
                <Text style={[styles.detailLabel, { color: C.muted }]}>Example exchange rate</Text>
                <Text style={[styles.detailValue, { color: C.text }]}>1 USD = {destination.rate} {destination.currency}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: C.muted }]}>Example fee</Text>
                <Text style={[styles.detailValue, { color: C.text }]}>$0.00</Text>
              </View>
              <View style={[styles.totalPanel, { backgroundColor: C.blueSoft }]}>
                <Text style={[styles.totalLabel, { color: C.text }]}>Illustrative total</Text>
                <Text style={[styles.totalAmount, { color: C.blue }]}>$100.00</Text>
              </View>
              <TouchableOpacity onPress={() => showDemoInfo('Demo preview', 'This is the end of the illustrative flow. No recipient details, payment details, or real transfer information is collected.')} style={[styles.primaryButton, { backgroundColor: C.blue }]}>
                <Text style={styles.primaryButtonText}>Preview complete</Text><Text style={styles.buttonArrow}>→</Text>
              </TouchableOpacity>
              <Text style={[styles.centerNote, { color: C.muted }]}>This preview does not create a transaction or collect money.</Text>
            </View>
            <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: C.text }]}>How the experience works</Text></View>
            {[
              ['01', 'Choose a destination', 'Select where the recipient is located.'],
              ['02', 'Review the estimate', 'See an illustrative amount, rate and fee.'],
              ['03', 'Review the details', 'A real product would show a clear confirmation before any action.'],
            ].map(([number, title, detail]) => (
              <View key={number} style={[styles.stepCard, { backgroundColor: C.surface, borderColor: C.border }]}>
                <View style={[styles.stepNumber, { backgroundColor: C.blueSoft }]}><Text style={[styles.stepNumberText, { color: C.blue }]}>{number}</Text></View>
                <View style={{ flex: 1 }}><Text style={[styles.stepTitle, { color: C.text }]}>{title}</Text><Text style={[styles.stepText, { color: C.muted }]}>{detail}</Text></View>
              </View>
            ))}
          </>
        )}

        {activeTab === 'Activity' && (
          <>
            <Text style={[styles.eyebrow, { color: C.blue }]}>YOUR HISTORY</Text>
            <Text style={[styles.pageTitle, { color: C.text }]}>Activity</Text>
            <Text style={[styles.subtitle, { color: C.muted }]}>A clear view of your sample Homeward activity.</Text>
            <View style={[styles.demoStrip, { backgroundColor: C.blueSoft, marginTop: 20 }]}>
              <View style={[styles.demoDot, { backgroundColor: C.blue }]} />
              <View style={{ flex: 1 }}><Text style={[styles.demoStripTitle, { color: C.text }]}>Demo records only</Text><Text style={[styles.demoStripText, { color: C.muted }]}>No real payments have taken place.</Text></View>
              <Text style={[styles.demoTag, { color: C.blue }]}>DEMO</Text>
            </View>
            <View style={[styles.activityHero, { backgroundColor: C.blue }]}>
              <Text style={styles.activityHeroKicker}>SAMPLE TRANSACTIONS</Text>
              <Text style={styles.activityHeroNumber}>02</Text>
              <Text style={styles.activityHeroSub}>Fictional completed records</Text>
              <View style={styles.activityHeroBadge}><Text style={{ fontSize: 22, color: '#FFFFFF' }}>↗</Text></View>
            </View>
            <View style={styles.sectionHeading}>
              <Text style={[styles.sectionTitle, { color: C.text }]}>Recent activity</Text>
              <Text style={[styles.demoTag, { color: C.muted }]}>2 RECORDS</Text>
            </View>
            {DEMO_ACTIVITY.map((item) => (
              <TouchableOpacity key={item.ref} onPress={() => showDemoInfo('Sample receipt', `${item.ref}\n${item.name}\n${item.country}\n${item.amount}\n\nFictional demo record only. No financial transaction occurred.`)} style={[styles.activityCard, { backgroundColor: C.surface, borderColor: C.border }]}>
                <View style={[styles.personAvatar, { backgroundColor: item.tint }]}><Text style={[styles.personInitial, { color: item.ink }]}>{item.initials}</Text></View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.personName, { color: C.text }]}>{item.name}</Text>
                  <Text style={[styles.personDetail, { color: C.muted }]}>{item.ref} · {item.country}</Text>
                  <Text style={[styles.activityStatus, { color: C.text }]}>● Demo complete</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.activityAmountText, { color: C.text }]}>{item.amount}</Text>
                  <Text style={[styles.personDetail, { color: C.muted }]}>Sample</Text>
                </View>
                <Text style={[styles.chevron, { color: C.muted }]}>›</Text>
              </TouchableOpacity>
            ))}
            <View style={[styles.notice, { backgroundColor: C.greenSoft }]}>
              <Text style={[styles.noticeTitle, { color: C.text }]}>Your records stay clear</Text>
              <Text style={[styles.noticeText, { color: C.muted }]}>These are sample receipts for design testing. They are not evidence of a payment or transfer.</Text>
            </View>
          </>
        )}

        {activeTab === 'Recipients' && (
          <>
            <Text style={[styles.eyebrow, { color: C.blue }]}>YOUR CONNECTIONS</Text>
            <Text style={[styles.pageTitle, { color: C.text }]}>Recipients</Text>
            <Text style={[styles.subtitle, { color: C.muted }]}>Keep the people who matter close.</Text>
            <View style={[styles.recipientCountCard, { backgroundColor: C.blue }]}>
              <Text style={styles.activityHeroKicker}>SAVED PEOPLE</Text>
              <Text style={styles.activityHeroNumber}>02</Text>
              <Text style={styles.activityHeroSub}>Fictional demo profiles</Text>
            </View>
            <View style={[styles.searchBox, { backgroundColor: C.surface, borderColor: C.border }]}>
              <Text style={{ fontSize: 17, marginRight: 9 }}>⌕</Text>
              <TextInput value={recipientSearch} onChangeText={setRecipientSearch} placeholder="Search recipients" placeholderTextColor={C.muted} style={[styles.searchInput, { color: C.text }]} />
            </View>
            <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: C.text }]}>Saved people</Text><Text style={[styles.demoTag, { color: C.muted }]}>{filteredRecipients.length} PROFILES</Text></View>
            <View style={[styles.listCard, { backgroundColor: C.surface, borderColor: C.border }]}>
              {filteredRecipients.map((person, index) => {
                const country = COUNTRIES.find((item) => item.code === person.country)!;
                return (
                  <View key={person.name} style={[styles.recipientRow, index > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}>
                    <View style={[styles.personAvatar, { backgroundColor: person.tint }]}><Text style={[styles.personInitial, { color: person.ink }]}>{person.initials}</Text></View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={[styles.personName, { color: C.text }]}>{person.name}</Text>
                      <Text style={[styles.personDetail, { color: C.muted }]}>{country.name} · {person.relation}</Text>
                      <Text style={[styles.fictionalLabel, { color: C.text }]}>FICTIONAL DEMO PROFILE</Text>
                    </View>
                    <Text style={{ fontSize: 23 }}>{country.flag}</Text>
                  </View>
                );
              })}
              {filteredRecipients.length === 0 && <View style={{ padding: 22 }}><Text style={[styles.bodyMuted, { color: C.muted }]}>No demo recipients match that search.</Text></View>}
            </View>
            <View style={[styles.notice, { backgroundColor: C.blueSoft }]}>
              <Text style={[styles.noticeTitle, { color: C.blue }]}>About demo recipients</Text>
              <Text style={[styles.noticeText, { color: C.muted }]}>These profiles are examples only. No real recipient, bank details, or payment information is stored.</Text>
            </View>
          </>
        )}

        {activeTab === 'Account' && (
          <>
            <Text style={[styles.eyebrow, { color: C.blue }]}>YOUR PROFILE</Text>
            <Text style={[styles.pageTitle, { color: C.text }]}>Your profile</Text>
            <Text style={[styles.subtitle, { color: C.muted }]}>Manage your Homeward app preferences.</Text>
            <View style={[styles.profileCard, { backgroundColor: C.blue }]}>
              <View style={styles.profileAvatar}><Text style={styles.profileAvatarText}>A</Text></View>
              <Text style={styles.profileName}>Abudorme</Text>
              <Text style={styles.profileCaption}>Homeward demo user</Text>
              <View style={styles.profileTag}><Text style={styles.profileTagText}>DEMO PROFILE</Text></View>
            </View>

            <Text style={[styles.sectionTitle, { color: C.text, marginTop: 27 }]}>Appearance</Text>
            <View style={[styles.settingsCard, { backgroundColor: C.surface, borderColor: C.border }]}>
              <Text style={[styles.settingsDescription, { color: C.muted }]}>Choose how Homeward looks on this device.</Text>
              <View style={styles.choiceRow}>
                {(['system', 'light', 'dark'] as Appearance[]).map((option) => (
                  <TouchableOpacity key={option} onPress={() => saveAppearance(option)} style={[styles.choiceButton, { backgroundColor: appearance === option ? C.blue : C.input, borderColor: appearance === option ? C.blue : C.border }]}>
                    <Text style={[styles.choiceText, { color: appearance === option ? '#FFFFFF' : C.text }]}>{option[0].toUpperCase() + option.slice(1)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <Text style={[styles.sectionTitle, { color: C.text, marginTop: 25 }]}>Security</Text>
            <View style={[styles.settingsCard, { backgroundColor: C.surface, borderColor: C.border }]}>
              <View style={styles.settingRow}>
                <View style={{ flex: 1, paddingRight: 12 }}><Text style={[styles.settingTitle, { color: C.text }]}>Face ID</Text><Text style={[styles.settingsDescription, { color: C.muted }]}>Use Face ID to unlock Homeward on this device.</Text></View>
                <Switch value={faceIdEnabled} onValueChange={(enabled) => enabled ? enableFaceId() : disableFaceId()} trackColor={{ false: '#AAB5AE', true: '#121212' }} thumbColor="#FFFFFF" />
              </View>
            </View>

            <Text style={[styles.sectionTitle, { color: C.text, marginTop: 25 }]}>Preferences</Text>
            <View style={[styles.settingsCard, { backgroundColor: C.surface, borderColor: C.border }]}>
              <Text style={[styles.settingTitle, { color: C.text }]}>Default destination</Text>
              <Text style={[styles.settingsDescription, { color: C.muted, marginBottom: 13 }]}>Choose the country shown first in the demo experience.</Text>
              <View style={styles.countryWrap}>
                {COUNTRIES.map((country) => (
                  <TouchableOpacity key={country.code} onPress={() => saveDefaultCountry(country.code)} style={[styles.countryChoice, { backgroundColor: defaultCountry === country.code ? C.blueSoft : C.input, borderColor: defaultCountry === country.code ? C.blue : C.border }]}>
                    <Text style={{ color: C.text, fontSize: 12, fontWeight: '700' }}>{country.flag} {country.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={[styles.hairline, { backgroundColor: C.border, marginVertical: 16 }]} />
              <View style={styles.settingRow}>
                <View style={{ flex: 1, paddingRight: 12 }}><Text style={[styles.settingTitle, { color: C.text }]}>Delivery notifications</Text><Text style={[styles.settingsDescription, { color: C.muted }]}>Save your notification preference for this demo.</Text></View>
                <Switch value={notificationsEnabled} onValueChange={saveNotifications} trackColor={{ false: '#AAB5AE', true: '#121212' }} thumbColor="#FFFFFF" />
              </View>
            </View>

            <Text style={[styles.sectionTitle, { color: C.text, marginTop: 25 }]}>Rate alerts</Text>
            <View style={[styles.settingsCard, { backgroundColor: C.surface, borderColor: C.border }]}>
              <Text style={[styles.settingsDescription, { color: C.muted, marginBottom: 14 }]}>Save an example target rate. Live rates are not monitored.</Text>
              <Text style={[styles.fieldLabel, { color: C.muted }]}>DESTINATION CURRENCY</Text>
              <View style={styles.countryWrap}>
                {COUNTRIES.map((country) => (
                  <TouchableOpacity key={country.code} onPress={() => setRateAlertCountry(country.code)} style={[styles.currencyChoice, { backgroundColor: rateAlertCountry === country.code ? C.blueSoft : C.input, borderColor: rateAlertCountry === country.code ? C.blue : C.border }]}>
                    <Text style={{ color: C.text, fontSize: 11, fontWeight: '700' }}>{country.currency}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={[styles.fieldLabel, { color: C.muted, marginTop: 15 }]}>TARGET RATE (1 USD)</Text>
              <TextInput value={rateAlertTarget} onChangeText={setRateAlertTarget} placeholder="Example: 130.00" placeholderTextColor={C.muted} keyboardType="decimal-pad" style={[styles.textInput, { color: C.text, backgroundColor: C.input, borderColor: C.border }]} />
              <TouchableOpacity onPress={addRateAlert} style={[styles.secondaryButton, { backgroundColor: C.blueSoft, marginTop: 11 }]}><Text style={[styles.secondaryButtonText, { color: C.blue }]}>+ Save demo rate alert</Text></TouchableOpacity>
              {rateAlerts.map((alert, index) => {
                const country = COUNTRIES.find((item) => item.code === alert.country);
                return (
                  <View key={`${alert.country}-${alert.target}-${index}`} style={[styles.alertRow, { borderTopColor: C.border }]}>
                    <View style={{ flex: 1 }}><Text style={[styles.settingTitle, { color: C.text }]}>{country?.flag ?? '🌍'} {country?.currency ?? alert.country}</Text><Text style={[styles.settingsDescription, { color: C.muted }]}>Target: {alert.target}</Text></View>
                    <TouchableOpacity onPress={() => removeRateAlert(index)}><Text style={{ color: '#C24B4B', fontWeight: '800', fontSize: 12 }}>Remove</Text></TouchableOpacity>
                  </View>
                );
              })}
            </View>

            <Text style={[styles.sectionTitle, { color: C.text, marginTop: 25 }]}>Referral code</Text>
            <View style={[styles.settingsCard, styles.referralRow, { backgroundColor: C.surface, borderColor: C.border }]}>
              <View style={{ flex: 1 }}><Text style={[styles.fieldLabel, { color: C.muted }]}>YOUR DEMO CODE</Text><Text style={[styles.referralCode, { color: C.text }]}>DEMO2026</Text><Text style={[styles.settingsDescription, { color: C.muted }]}>Example only · No monetary value</Text></View>
              <TouchableOpacity onPress={() => Share.share({ message: 'Homeward demo referral code: DEMO2026' })} style={[styles.secondaryButton, { backgroundColor: C.blueSoft }]}><Text style={[styles.secondaryButtonText, { color: C.blue }]}>Share</Text></TouchableOpacity>
            </View>

            <Text style={[styles.sectionTitle, { color: C.text, marginTop: 25 }]}>Support and legal</Text>
            <View style={[styles.settingsCard, { backgroundColor: C.surface, borderColor: C.border, paddingVertical: 2 }]}>
              {[
                { icon: '💬', title: 'Help and support', subtitle: 'Frequently asked questions', action: () => showDemoInfo('Help and support', 'Homeward is a fictional mobile preview. No real transfers are created. Delivery times, fees, exchange rates and payment status are illustrative only.') },
                { icon: '📄', title: 'Terms of use', subtitle: 'Demo terms and limitations', action: () => showDemoInfo('Terms of use', 'This prototype is for demonstration and learning only. It does not provide money-transfer services, accept payments, or create financial transactions.') },
                { icon: '🔒', title: 'Privacy information', subtitle: 'What this preview stores', action: () => showDemoInfo('Privacy information', 'This app stores selected demo preferences on this device. Do not enter real banking, payment, identity, or other sensitive information.') },
                { icon: 'ℹ️', title: 'About Homeward', subtitle: 'Mobile preview · Demo mode', action: () => showDemoInfo('About Homeward', 'Homeward Mobile Preview 1.0. A fictional product demonstration. No real money, identity checks, or transfers.') },
              ].map((item, index, items) => (
                <View key={item.title}>
                  <TouchableOpacity onPress={item.action} style={styles.supportRow}>
                    <Text style={{ fontSize: 19, width: 35 }}>{item.icon}</Text>
                    <View style={{ flex: 1 }}><Text style={[styles.settingTitle, { color: C.text }]}>{item.title}</Text><Text style={[styles.settingsDescription, { color: C.muted }]}>{item.subtitle}</Text></View>
                    <Text style={[styles.chevron, { color: C.muted }]}>›</Text>
                  </TouchableOpacity>
                  {index < items.length - 1 && <View style={[styles.hairline, { backgroundColor: C.border }]} />}
                </View>
              ))}
            </View>
            <TouchableOpacity onPress={showSignOutInfo} style={[styles.signOutButton, { borderColor: C.border }]}>
              <Text style={[styles.settingTitle, { color: C.text }]}>Sign out</Text>
              <Text style={[styles.settingsDescription, { color: C.muted }]}>Not connected in this demo preview</Text>
            </TouchableOpacity>
            <View style={[styles.demoStrip, { backgroundColor: C.blueSoft, marginTop: 20 }]}>
              <View style={[styles.demoDot, { backgroundColor: C.blue }]} />
              <View style={{ flex: 1 }}><Text style={[styles.demoStripTitle, { color: C.text }]}>Demo mode enabled</Text><Text style={[styles.demoStripText, { color: C.muted }]}>No real payments, identity checks or transfers.</Text></View>
              <Text style={[styles.demoTag, { color: C.blue }]}>DEMO</Text>
            </View>
          </>
        )}

        <View style={styles.footer}>
          <Text style={[styles.footerBrand, { color: C.text }]}>homeward</Text>
          <Text style={[styles.footerText, { color: C.muted }]}>Moving people closer.</Text>
          <Text style={[styles.footerDisclaimer, { color: C.muted }]}>Fictional demonstration only. No financial transactions take place.</Text>
        </View>
      </ScrollView>

      {activeTab !== 'Account' && (
      <View style={[styles.bottomNav, { backgroundColor: C.surface, borderTopColor: C.border }]}>
        {([
          { tab: 'Home' as Tab, icon: '⌂', label: 'Home' },
          { tab: 'Activity' as Tab, icon: '↗', label: 'Activity' },
          { tab: 'Send' as Tab, icon: '➤', label: 'Send' },
          { tab: 'Recipients' as Tab, icon: '♧', label: 'People' },
            { tab: 'Account' as Tab, icon: '👤', label: 'Account' },
        ]).map((item) => {
          const selected = activeTab === item.tab;
          return (
            <TouchableOpacity key={item.tab} onPress={() => goTo(item.tab)} activeOpacity={0.75} style={styles.navItem}>
              <View style={[styles.navIconWrap, item.tab === 'Send' && { backgroundColor: C.blue }, item.tab === 'Send' && !selected && { opacity: 0.92 }, selected && item.tab !== 'Send' && { backgroundColor: C.blueSoft }]}>
                <Text style={[styles.navIcon, { color: item.tab === 'Send' ? '#FFFFFF' : selected ? C.blue : C.muted }]}>{item.icon}</Text>
              </View>
              <Text style={[styles.navLabel, { color: selected ? C.blue : C.muted, fontWeight: selected ? '800' : '600' }]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  brandMark: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  brandMarkText: { color: '#FFFFFF', fontSize: 24, fontWeight: '900' },
  loadingTitle: { fontSize: 20, fontWeight: '900', marginTop: 12 },
  bodyMuted: { fontSize: 13, marginTop: 7 },
  lockIcon: { width: 78, height: 78, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  lockTitle: { fontSize: 27, fontWeight: '900', marginTop: 23, marginBottom: 7 },
  header: { height: 68, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, borderBottomWidth: 1 },
  brandTextWrap: { marginLeft: 10, flex: 1 },
  brandName: { fontSize: 20, fontWeight: '900', letterSpacing: -0.7 },
  brandCaption: { fontSize: 8, fontWeight: '800', letterSpacing: 1.35, marginTop: 1 },
  headerAvatar: { width: 39, height: 39, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  headerAvatarText: { fontSize: 14, fontWeight: '900' },
  content: { paddingHorizontal: 19, paddingTop: 22, paddingBottom: 28 },
  homeGreeting: { marginBottom: 18 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.45 },
  pageTitle: { fontSize: 31, fontWeight: '900', letterSpacing: -1, marginTop: 7 },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 5 },
  demoStrip: { minHeight: 67, borderRadius: 15, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  demoDot: { width: 9, height: 9, borderRadius: 5 },
  demoStripTitle: { fontSize: 12, fontWeight: '800' },
  demoStripText: { fontSize: 10, marginTop: 3, lineHeight: 15 },
  demoTag: { fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  rateCard: { borderWidth: 1, borderRadius: 22, padding: 18, marginBottom: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardKicker: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  livePill: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20 },
  livePillText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  rateCountryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rateSide: { flex: 1 },
  rateCurrency: { fontSize: 22, fontWeight: '900' },
  rateSmall: { fontSize: 11, marginTop: 4 },
  rateArrowCircle: { width: 38, height: 38, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginHorizontal: 12 },
  rateBig: { fontSize: 21, fontWeight: '900', marginTop: 22, letterSpacing: -0.3 },
  rateFootnote: { fontSize: 10, marginTop: 5 },
  primaryButton: { minHeight: 53, borderRadius: 15, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  primaryButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  buttonArrow: { color: '#FFFFFF', fontSize: 18, marginLeft: 9, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 25, marginBottom: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '900', letterSpacing: -0.3 },
  linkText: { fontSize: 12, fontWeight: '800' },
  quickGrid: { flexDirection: 'row', gap: 11 },
  quickCard: { flex: 1, minHeight: 127, borderRadius: 17, borderWidth: 1, padding: 14 },
  quickIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  quickTitle: { fontSize: 13, fontWeight: '900' },
  quickSub: { fontSize: 10, marginTop: 4 },
  listCard: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14 },
  personRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  personAvatar: { width: 45, height: 45, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  personInitial: { fontSize: 13, fontWeight: '900' },
  personName: { fontSize: 13, fontWeight: '800' },
  personDetail: { fontSize: 10, marginTop: 4 },
  chevron: { fontSize: 22, marginLeft: 8 },
  notice: { borderRadius: 15, padding: 15, marginTop: 19 },
  noticeTitle: { fontSize: 12, fontWeight: '900' },
  noticeText: { fontSize: 11, lineHeight: 17, marginTop: 5 },
  cardTitle: { fontSize: 17, fontWeight: '900' },
  sendCard: { borderWidth: 1, borderRadius: 22, padding: 17, marginTop: 18 },
  amountPanel: { borderWidth: 1, borderRadius: 15, padding: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 0.9, marginBottom: 6 },
  amountLarge: { fontSize: 27, fontWeight: '900', letterSpacing: -0.8 },
  currencyChip: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
  currencyChipText: { fontSize: 11, fontWeight: '800' },
  swapRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 7, gap: 9 },
  swapLine: { height: 1, flex: 1 },
  swapCircle: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1 },
  detailLabel: { fontSize: 11 },
  detailValue: { fontSize: 11, fontWeight: '800' },
  totalPanel: { borderRadius: 13, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 13 },
  totalLabel: { fontSize: 12, fontWeight: '800' },
  totalAmount: { fontSize: 17, fontWeight: '900' },
  centerNote: { fontSize: 10, textAlign: 'center', lineHeight: 15, marginTop: 12 },
  stepCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 15, padding: 13, marginBottom: 9 },
  stepNumber: { width: 39, height: 39, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  stepNumberText: { fontSize: 12, fontWeight: '900' },
  stepTitle: { fontSize: 12, fontWeight: '900' },
  stepText: { fontSize: 10, lineHeight: 15, marginTop: 3 },
  activityHero: { borderRadius: 21, padding: 20, marginTop: 19, marginBottom: 3, minHeight: 151 },
  activityHeroKicker: { color: '#D9E5FF', fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  activityHeroNumber: { color: '#FFFFFF', fontSize: 43, fontWeight: '900', marginTop: 4 },
  activityHeroSub: { color: '#E3EBFF', fontSize: 11, marginTop: 1 },
  activityHeroBadge: { position: 'absolute', right: 20, top: 46, width: 49, height: 49, borderRadius: 25, backgroundColor: 'rgba(255,255,255,0.17)', alignItems: 'center', justifyContent: 'center' },
  activityCard: { minHeight: 83, borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  activityStatus: { fontSize: 9, fontWeight: '800', marginTop: 5 },
  activityAmountText: { fontSize: 12, fontWeight: '900' },
  recipientCountCard: { borderRadius: 21, padding: 20, marginTop: 19, marginBottom: 18 },
  searchBox: { borderWidth: 1, borderRadius: 14, minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13 },
  searchInput: { flex: 1, fontSize: 12, paddingVertical: 10 },
  recipientRow: { minHeight: 85, flexDirection: 'row', alignItems: 'center', paddingVertical: 13 },
  fictionalLabel: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5, marginTop: 5 },
  profileCard: { borderRadius: 22, padding: 21, marginTop: 20, marginBottom: 3 },
  profileAvatar: { width: 58, height: 58, borderRadius: 19, backgroundColor: '#E2F2EC', alignItems: 'center', justifyContent: 'center' },
  profileAvatarText: { color: '#0F6B4F', fontSize: 25, fontWeight: '900' },
  profileName: { color: '#FFFFFF', fontSize: 23, fontWeight: '900', marginTop: 14 },
  profileCaption: { color: '#D9E5FF', fontSize: 11, marginTop: 4 },
  profileTag: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.17)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, marginTop: 13 },
  profileTagText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  settingsCard: { borderWidth: 1, borderRadius: 17, padding: 15, marginTop: 11 },
  settingsDescription: { fontSize: 10, lineHeight: 15, marginTop: 4 },
  choiceRow: { flexDirection: 'row', gap: 7, marginTop: 13 },
  choiceButton: { flex: 1, borderWidth: 1, borderRadius: 11, paddingVertical: 11, alignItems: 'center' },
  choiceText: { fontSize: 11, fontWeight: '800' },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settingTitle: { fontSize: 12, fontWeight: '900' },
  countryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 3 },
  countryChoice: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 8 },
  currencyChoice: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 },
  hairline: { height: 1, width: '100%' },
  textInput: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 11, fontSize: 13 },
  secondaryButton: { borderRadius: 11, paddingHorizontal: 13, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  secondaryButtonText: { fontSize: 11, fontWeight: '900' },
  alertRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, paddingTop: 12, marginTop: 12 },
  referralRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  referralCode: { fontSize: 20, fontWeight: '900', marginTop: 3 },
  supportRow: { minHeight: 63, flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  signOutButton: { borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 19 },
  footer: { alignItems: 'center', paddingVertical: 28, paddingHorizontal: 15 },
  footerBrand: { fontSize: 16, fontWeight: '900', letterSpacing: -0.3 },
  footerText: { fontSize: 10, marginTop: 4 },
  footerDisclaimer: { fontSize: 9, textAlign: 'center', lineHeight: 14, marginTop: 10 },
  bottomNav: { height: 76, borderTopWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingBottom: 4 },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navIconWrap: { width: 36, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  navIcon: { fontSize: 21, fontWeight: '800' },
  navLabel: { fontSize: 9, marginTop: 3 },
});
