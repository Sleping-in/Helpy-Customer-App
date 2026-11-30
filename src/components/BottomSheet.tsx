import { memo, useCallback, useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import {
  Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet,
  useWindowDimensions, type StyleProp, type ViewStyle,
} from 'react-native'
import { colors } from '../lib/theme'
import { useReducedMotion } from './auth/useReducedMotion'

const opening = Easing.bezier(0.22, 1, 0.36, 1)
const closing = Easing.bezier(0.4, 0, 1, 1)

export function useSheetMotion() {
  const { height } = useWindowDimensions()
  const reduceMotion = useReducedMotion()
  const [sheet] = useState(() => new Animated.Value(0))
  const [backdrop] = useState(() => new Animated.Value(0))
  const animate = useCallback((open: boolean, onFinish?: () => void) => {
    const ease = open ? opening : closing
    const toValue = open ? 1 : 0
    const animation = Animated.parallel([
      Animated.timing(sheet, { toValue, duration: reduceMotion ? 0 : open ? 420 : 260, easing: ease, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(backdrop, { toValue, duration: reduceMotion ? 0 : open ? 320 : 200, easing: ease, useNativeDriver: Platform.OS !== 'web' }),
    ])
    animation.start(({ finished }) => { if (finished) onFinish?.() })
    return () => animation.stop()
  }, [backdrop, reduceMotion, sheet])

  return { animate, backdrop, translateY: sheet.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }
}

export function SheetBackdrop({ opacity }: { opacity: Animated.Value }) {
  return <Animated.View pointerEvents="none" style={[styles.backdrop, { opacity }]} />
}

// Keep the last visible contents in place while the card slides out.
const SheetContents = memo(function SheetContents({ children }: { visible: boolean; children: ReactNode }) {
  return <>{children}</>
}, (_, next) => !next.visible)

export function BottomSheet({ visible, onClose, onDismiss, backdropLabel = 'Dismiss sheet', keyboard, style, children }: {
  visible: boolean
  onClose: () => void
  onDismiss?: () => void
  backdropLabel?: string
  keyboard?: boolean
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const [presented, setPresented] = useState(false)
  const { animate, backdrop, translateY } = useSheetMotion()
  const afterDismiss = useEffectEvent(() => onDismiss?.())

  useEffect(() => {
    if (!presented) return
    return animate(visible, visible ? undefined : () => {
      setPresented(false)
      if (Platform.OS !== 'ios') requestAnimationFrame(() => afterDismiss())
    })
  }, [animate, presented, visible])

  return <Modal visible={visible || presented} transparent animationType="none" presentationStyle="overFullScreen"
    statusBarTranslucent navigationBarTranslucent onShow={() => setPresented(true)} onDismiss={onDismiss} onRequestClose={onClose}>
    <SheetBackdrop opacity={backdrop} />
    <Pressable accessibilityRole="button" accessibilityLabel={backdropLabel} onPress={onClose} style={StyleSheet.absoluteFill} />
    <KeyboardAvoidingView pointerEvents="box-none" style={styles.dock} behavior={keyboard && Platform.OS === 'ios' ? 'padding' : undefined}>
      <Animated.View accessibilityViewIsModal onAccessibilityEscape={onClose} pointerEvents={visible ? 'auto' : 'none'}
        style={[style, { transform: [{ translateY }] }]}>
        <SheetContents visible={visible}>{children}</SheetContents>
      </Animated.View>
    </KeyboardAvoidingView>
  </Modal>
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  dock: { flex: 1, justifyContent: 'flex-end' },
})
