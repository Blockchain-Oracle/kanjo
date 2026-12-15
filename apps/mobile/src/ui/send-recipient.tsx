import type { useSend } from '@kanjo/api-client'
import { shortAddress, type Contacts } from '@kanjo/domain'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { useRef, useState, type ComponentRef } from 'react'
import { Keyboard, Pressable, TextInput, View, useWindowDimensions } from 'react-native'

import { useEmber } from '@/lib/theme'
import { Icon } from './marks'
import { Avatar, Button, Row, Spread, Stack, TextButton } from './parts'
import { SearchField } from './search'
import { Sheet } from './sheet'
import { FACE, T } from './text'

type SendState = ReturnType<typeof useSend>

export function SendRecipient({ s, verified }: { s: SendState; verified: boolean }) {
  const p = useEmber()
  const compact = useWindowDimensions().width < 360
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const [pasteError, setPasteError] = useState('')
  const [contacts, openContacts] = useState(false)
  const [search, setSearch] = useState('')
  const hasContacts = verified && !!(s.saved.length || s.previous.length)
  const gap = compact ? 12 : 16

  function edit(to: string) {
    setPasteError('')
    s.edit({ to })
  }
  function select(address: string) {
    Keyboard.dismiss()
    edit(address)
    openContacts(false)
  }
  async function paste() {
    try {
      const address = (await Clipboard.getStringAsync()).trim()
      if (address) select(address)
      else setPasteError('Copy a wallet address and try again.')
    } catch {
      setPasteError('Couldn’t read the clipboard. Paste the address in the field.')
    }
  }

  return (
    <Stack gap={gap}>
      <Pressable
        accessible={false}
        onPress={() => input.current?.focus()}
        style={{
          backgroundColor: p.inset,
          borderRadius: 18,
          paddingHorizontal: compact ? 12 : 16,
          paddingVertical: compact ? 12 : 14,
          gap: 5,
          minHeight: compact ? 66 : 72,
        }}
      >
        <T role="rowSub" accessible={false}>
          Recipient
        </T>
        <View>
          {!s.to && (
            <T role="rowTitle" pointerEvents="none" accessible={false}>
              Solana wallet address
            </T>
          )}
          <TextInput
            ref={input}
            accessibilityLabel="Recipient address"
            accessibilityHint="Enter a Solana wallet address"
            editable={!s.busy}
            autoCorrect={false}
            autoCapitalize="none"
            spellCheck={false}
            multiline
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            maxLength={128}
            value={s.to}
            onChangeText={edit}
            style={{
              position: s.to ? 'relative' : 'absolute',
              width: '100%',
              fontFamily: FACE[500],
              letterSpacing: 0.29,
              padding: 0,
              minHeight: 20,
              color: p.fg,
            }}
          />
        </View>
      </Pressable>
      <Spread style={{ gap: 10, alignItems: 'stretch' }}>
        <Button kind="tonal" style={{ flex: 1, paddingHorizontal: 7 }} disabled={s.busy} onPress={paste}>
          Paste address
        </Button>
        <Button
          style={{ flex: 1, paddingHorizontal: 7 }}
          disabled={s.busy}
          onPress={() => {
            Keyboard.dismiss()
            router.push('/scan')
          }}
        >
          Scan QR
        </Button>
      </Spread>
      {!!pasteError && (
        <T role="bodySm" tone="fail" accessibilityRole="alert">
          {pasteError}
        </T>
      )}
      {!!s.to && (
        <Stack gap={8}>
          <T accessibilityLiveRegion="polite" role="bodySm" tone={s.problem ? 'fail' : 'fg2'}>
            {s.verdict}
          </T>
          {s.canRetry && (
            <TextButton style={{ minHeight: 48 }} onPress={s.retry}>
              Check again
            </TextButton>
          )}
          {s.valid && verified && (
            <>
              {s.naming && (
                <TextInput
                  style={{
                    paddingHorizontal: 16,
                    borderRadius: 18,
                    backgroundColor: p.inset,
                    color: p.fg,
                    fontFamily: FACE[500],
                    minHeight: 50,
                  }}
                  value={s.name}
                  onChangeText={s.setName}
                  accessibilityLabel="Recipient name"
                  placeholder="Name on this device"
                  placeholderTextColor={p.fg3}
                  maxLength={32}
                  returnKeyType="done"
                  onSubmitEditing={s.toggleSaved}
                />
              )}
              <TextButton style={{ minHeight: 48 }} onPress={s.toggleSaved}>
                {s.contact
                  ? 'Remove ' + s.contact.name + ' from saved'
                  : s.naming
                    ? 'Save on this device'
                    : 'Save recipient'}
              </TextButton>
            </>
          )}
        </Stack>
      )}
      {hasContacts && (
        <>
          <Recipients s={s} select={select} />
          <TextButton
            style={{ minHeight: 48, alignSelf: 'flex-start' }}
            onPress={() => {
              Keyboard.dismiss()
              setSearch('')
              openContacts(true)
            }}
          >
            Contacts
          </TextButton>
          <Sheet title="Choose recipient" open={contacts} onClose={() => openContacts(false)}>
            <Stack gap={gap}>
              <View style={{ flexDirection: 'row' }}>
                <SearchField
                  accessibilityLabel="Search saved recipients"
                  placeholder="Name or address"
                  value={search}
                  onChangeText={setSearch}
                />
              </View>
              <Recipients s={s} select={select} search={search} />
            </Stack>
          </Sheet>
        </>
      )}
    </Stack>
  )
}

function Recipients({ s, select, search = '' }: { s: SendState; select: (address: string) => void; search?: string }) {
  const p = useEmber()
  const compact = useWindowDimensions().width < 360
  const term = search.trim().replace(/^@/, '').toLowerCase()
  const recent = s.previous.map((address) => ({
    address,
    name: s.saved.find((item) => item.address === address)?.name ?? '',
  }))

  function section(title: string, items: Contacts) {
    const matches = items.filter(({ address, name }) => (name + ' ' + address).toLowerCase().includes(term))
    if (!matches.length) return null
    return (
      <>
        <T role="title" accessibilityRole="header" style={{ minHeight: 27 }}>
          {title}
        </T>
        <View>
          {matches.map(({ name, address }) => {
            const selected = address === s.to
            const short = shortAddress(address)
            return (
              <Pressable
                key={address}
                accessibilityRole="button"
                accessibilityLabel={name ? name + ', ' + address : address}
                accessibilityState={{ selected, disabled: s.busy }}
                disabled={s.busy}
                onPress={() => select(address)}
                style={({ pressed }) => ({ borderRadius: 18, backgroundColor: pressed ? p.state : 'transparent' })}
              >
                <Row
                  lead={<Avatar address={Array.from(name || address)[0]} size={compact ? 34 : 40} />}
                  title={name || short}
                  sub={name ? short : undefined}
                  end={<Icon name={selected ? 'check' : 'caret-right'} />}
                />
              </Pressable>
            )
          })}
        </View>
      </>
    )
  }
  return (
    <>
      {section('Saved on this device', s.saved)}
      {section('Recent', recent)}
    </>
  )
}
