import { Alert, Linking, Share } from 'react-native'

import { API_URL } from './api'
import { APP_ORIGIN } from './config'

const SHARE_ORIGIN = process.env.EXPO_PUBLIC_SHARE_ORIGIN ?? APP_ORIGIN

/** A bill made against a local API has no public page, so it has no link to share unless one is set. */
export const canShare = !API_URL.startsWith('http://localhost') || !!process.env.EXPO_PUBLIC_SHARE_ORIGIN

export const billUrl = (id: string) => SHARE_ORIGIN + '/r/' + id
export const shareText = (message: string) =>
  void Share.share({ message }).catch(() => Alert.alert('Could not share the link', 'Copy it instead.'))
export const openLink = (url: string) =>
  void Linking.openURL(url).catch(() => Alert.alert('Could not open the link', 'Copy it instead.'))
