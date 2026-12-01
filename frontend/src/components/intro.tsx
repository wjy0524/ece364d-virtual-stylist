import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { COLORS } from './ui';

const MIN_SHOW_MS = 1200;

/**
 * Logo shown over the app on launch. The logo fades and grows in, stays until
 * `ready` (the saved login is restored) and at least MIN_SHOW_MS has passed,
 * then the whole cover fades out to reveal the already-rendered app.
 */
export function Intro({ ready }: { ready: boolean }) {
  const logo = useRef(new Animated.Value(0)).current;
  const cover = useRef(new Animated.Value(1)).current;
  const [minDone, setMinDone] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    Animated.timing(logo, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    const t = setTimeout(() => setMinDone(true), MIN_SHOW_MS);
    return () => clearTimeout(t);
  }, [logo]);

  useEffect(() => {
    if (!ready || !minDone) return;
    Animated.timing(cover, { toValue: 0, duration: 400, easing: Easing.in(Easing.quad), useNativeDriver: true })
      .start(() => setGone(true));
  }, [ready, minDone, cover]);

  if (gone) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cover, { opacity: cover }]}>
      <Animated.Image
        source={require('../../assets/images/logo.png')}
        resizeMode="contain"
        style={[styles.logo, {
          opacity: logo,
          transform: [{ scale: logo.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
        }]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: { backgroundColor: COLORS.bg, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  logo: { width: 220, height: 147 },
});
