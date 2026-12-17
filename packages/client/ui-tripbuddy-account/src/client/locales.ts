/** TripBuddy account launcher copy, owned by the TripBuddy account feature. */

/** English TripBuddy account dictionary. */
export const en = {
  menu: 'Account menu',
  more: 'More',
  settings: 'Settings',
  signOut: 'Sign out',
  signOutDescription: 'Sign out of this account and return to the login window.',
  cancel: 'Cancel',
  close: 'Close',
  failed: 'Could not complete the operation. Try again.',
} as const

/** TripBuddy account locale keys. */
export type TripBuddyAccountKey = keyof typeof en

/** Chinese TripBuddy account dictionary. */
export const zh: Record<TripBuddyAccountKey, string> = {
  menu: '账号菜单',
  more: '更多',
  settings: '设置',
  signOut: '退出登录',
  signOutDescription: '退出当前账号并返回登录窗口。',
  cancel: '取消',
  close: '关闭',
  failed: '操作未完成，请重试。',
}

/** Japanese dictionary, checked against the English keys. */
export const ja = {
  menu: 'アカウントメニュー',
  more: 'その他',
  settings: '設定',
  signOut: 'ログアウト',
  signOutDescription: 'このアカウントからログアウトし、ログインウィンドウに戻ります。',
  cancel: 'キャンセル',
  close: '閉じる',
  failed: '操作を完了できませんでした。もう一度お試しください。',
} satisfies Record<TripBuddyAccountKey, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  menu: 'Menú de cuenta',
  more: 'Más',
  settings: 'Configuración',
  signOut: 'Cerrar sesión',
  signOutDescription: 'Cierra la sesión de esta cuenta y vuelve a la ventana de inicio de sesión.',
  cancel: 'Cancelar',
  close: 'Cerrar',
  failed: 'No se pudo completar la operación. Intentar otra vez.',
} satisfies Record<TripBuddyAccountKey, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  menu: 'Menu du compte',
  more: 'Plus',
  settings: 'Paramètres',
  signOut: 'Se déconnecter',
  signOutDescription: 'Déconnectez-vous de ce compte et revenez à la fenêtre de connexion.',
  cancel: 'Annuler',
  close: 'Fermer',
  failed: "Impossible de terminer l'opération. Essayer à nouveau.",
} satisfies Record<TripBuddyAccountKey, string>

/** German dictionary, checked against the English keys. */
export const de = {
  menu: 'Kontomenü',
  more: 'Mehr',
  settings: 'Einstellungen',
  signOut: 'Abmelden',
  signOutDescription: 'Melden Sie sich von diesem Konto ab und kehren Sie zum Anmeldefenster zurück.',
  cancel: 'Abbrechen',
  close: 'Schließen',
  failed: 'Der Vorgang konnte nicht abgeschlossen werden. Versuchen Sie es erneut.',
} satisfies Record<TripBuddyAccountKey, string>

/** Russian dictionary, checked against the English keys. */
export const ru = {
  menu: 'Меню аккаунта',
  more: 'Ещё',
  settings: 'Настройки',
  signOut: 'Выйти',
  signOutDescription: 'Выйдите из этой учетной записи и вернитесь в окно входа.',
  cancel: 'Отмена',
  close: 'Закрыть',
  failed: 'Не удалось завершить операцию. Попробуйте еще раз.',
} satisfies Record<TripBuddyAccountKey, string>

/** Portuguese dictionary, checked against the English keys. */
export const pt = {
  menu: 'Menu da conta',
  more: 'Mais',
  settings: 'Configurações',
  signOut: 'Sair',
  signOutDescription: 'Saia desta conta e retorne à janela de login.',
  cancel: 'Cancelar',
  close: 'Fechar',
  failed: 'Não foi possível concluir a operação. Tente novamente.',
} satisfies Record<TripBuddyAccountKey, string>
