import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import styles from './styles';

export const Button = ({label, onPress, colors, kind = 'primary', disabled = false, testID}) => {
  const primary = kind === 'primary';
  return (
    <TouchableOpacity
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.button,
        primary ? {backgroundColor: colors.primary} : {borderWidth: 1, borderColor: colors.border},
        {opacity: disabled ? 0.5 : 1},
      ]}>
      <Text style={[styles.buttonText, {color: primary ? colors.onPrimary : colors.text}]}>{label}</Text>
    </TouchableOpacity>
  );
};

export const Chip = ({label, sub, selected, onPress, colors, testID}) => (
  <TouchableOpacity
    accessibilityRole="tab"
    accessibilityState={{selected}}
    testID={testID}
    onPress={onPress}
    style={[styles.chip, {borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primary : colors.surface}]}>
    <Text style={[styles.chipLabel, {color: selected ? colors.onPrimary : colors.text}]}>{label}</Text>
    {sub ? <Text style={[styles.chipSub, {color: selected ? colors.onPrimary : colors.textSecondary}]}>{sub}</Text> : null}
  </TouchableOpacity>
);

export const Badge = ({label, tone, colors}) => (
  <View style={[styles.badge, {backgroundColor: colors[tone] || colors.neutral}]}>
    <Text style={[styles.badgeText, {color: colors.onPrimary}]}>{label}</Text>
  </View>
);

export const Notice = ({title, children, colors, tone = 'warning'}) => (
  <View style={[styles.notice, {borderColor: colors[tone] || colors.border, backgroundColor: colors.surface}]}>
    {title ? <Text style={[styles.noticeTitle, {color: colors.text}]}>{title}</Text> : null}
    {children}
  </View>
);

export const Centered = ({children}) => <View style={styles.centered}>{children}</View>;
