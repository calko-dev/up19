// Every word the app shows. To add a language, copy a block, translate it,
// add icons/flag-<code>.svg, and list both files' names in sw.js.
// Keys with the same name as a data-i18n attribute in index.html fill that element.

// Used when the phone is set to a language the app doesn't have.
export const DEFAULT_LANGUAGE = 'pt-BR';

const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export const LANGUAGES = {
  'en-US': {
    label: 'English (US)',
    dates: 'en-GB',                           // "Sunday 27 Dec", day first
    list: (a, b) => `${a} and ${b}`,
    minutes: 'm',
    language: 'Language',
    pageTitle: 'UP19 set times',
    daysLabel: 'Festival days', stagesLabel: 'Stages',
    loading: 'Loading set times…',
    status: 'Bahia time', statusOffline: 'Bahia time, saved for offline',
    today: 'today', hasClashes: 'has clashes', clashesWithFavorite: 'clashes with another favorite',
    now: 'Now', clash: 'Clash',
    free: d => `${d} free`, withoutSets: d => `${d} without sets`,
    overlap: d => `${d} overlap`,
    dayClashes: c => `${n(c, 'clash', 'clashes')} in your favorites this day`,

    onlyFavs: 'Favorites only', openImport: 'Paste link', openShare: 'Share my picks',
    close: 'Close', undo: 'Undo',

    clashesWith: (title, d) => `Clashes with ${title}, ${d} overlap`,
    clashesWithMany: c => `Clashes with ${c} of your favorites`,
    removed: title => `Removed ${title}`,
    storageBlocked: "This browser is blocking storage, so favorites won't be kept",
    updated: 'Set times updated',

    loadFailed: 'The set times could not be loaded. Connect to the internet and reload.',
    stagesOff: 'All stages are turned off.', showStages: 'Show all stages',
    noFavs: (day, filtered) => `No favorites on ${day}${filtered ? ' on these stages' : ''}. Tap any set to add it.`,
    showSets: 'Show all sets',
    noSets: day => `No sets on ${day} on these stages.`,

    shareTitle: 'Share my picks',
    shareCount: c => `${n(c, 'set', 'sets')} in your favorites, from every stage and day.`,
    yourName: 'Your name (optional)', link: 'Link',
    shareHint: 'The link holds a copy of your picks as they are now. Send a new one if you change them.',
    copyLink: 'Copy link', copied: 'Copied', copyManually: 'Select the link above to copy it', copyFromBar: 'Copy it from the address bar',
    shareLink: 'Share link', shareEmpty: 'Tap some sets first, then share them',
    shareMessage: name => (name ? `${name}'s UP19 picks` : 'My UP19 picks'),

    importTitle: 'Paste a link',
    importIntro: 'Got picks from a friend, or a group invite? Paste the link, or the whole message with the link in it.',
    sharedLink: 'Shared link', paste: 'Paste', seePicks: 'Open',
    importError: 'There is no shared link in that text. Copy the full link, including the part after “#”.',

    picksFrom: name => (name ? `Picks from ${name}` : 'Shared picks'),
    owned: 'Already in your favorites',
    clashesWithYour: titles => `Clashes with your ${titles}`,
    noneKnown: 'None of these sets are in the schedule on this device. If it is out of date, connect to the internet and open the link again.',
    allOwned: c => `You already have ${c === 1 ? 'this set' : `all ${c} sets`}.`,
    summary: (c, mine) => `${n(c, 'set', 'sets')}${mine ? `, ${mine} already in your favorites` : ''}. Adding never removes anything you have.`,
    skipped: c => `${n(c, 'pick', 'picks')} skipped because ${c === 1 ? "it isn't" : "they aren't"} in this schedule.`,
    homeScreen: 'Using the home-screen version? Its favorites can be separate from this browser. Copy this link, then tap “Paste link” there. ',
    addSelected: c => (c ? `Add selected (${c})` : 'Add selected'), addAll: 'Add all to my favorites',
    added: (c, clashes) => `Added ${n(c, 'set', 'sets')} to your favorites${clashes ? `. ${n(clashes, 'clash', 'clashes')} to sort out` : ''}`,
    emptyLink: 'That link has no picks in it',

    joinTitle: 'Join the group',
    joinLoading: 'Finding the group…',
    joinName: 'Your name or nickname',
    joinPrivacy: 'Everyone with the group link can see your name and favorites.',
    joinWho: 'Already on the list? Tap your name, for example if you joined from another browser or phone.',
    joinNameTaken: name => `${name} is already on the list. If that's you, tap the name below. If not, add something to yours.`,
    joinNameMissing: 'Enter a name first',
    join: 'Join', joinAs: name => `Continue as ${name}`,
    joinAsHint: name => `Your favorites here will be combined with the ones ${name} already has in the group.`,
    joined: 'You are in. Your favorites now stay in sync with the group.',
    tryAgain: 'Try again',
    groupOffline: 'No connection to the group right now. Try again when you have signal.',
    groupBadCode: 'This group link no longer works. Ask for a new one.',
    groupFull: 'The group is full.',
    groupGone: 'You are no longer in the group. Your favorites are still on this phone.',
    groupTitle: 'Group picks', tabSets: 'Top sets', tabPeople: 'People',
    groupButton: c => `Group picks, ${n(c, 'person', 'people')}`,
    day: 'Day', stage: 'Stage', allDays: 'All days', allStages: 'All stages',
    groupEmpty: 'Nobody has favorited a set here yet.',
    groupUpdated: ago => `Updated ${ago}`, groupPending: 'Your latest changes will be sent when there is signal.',
    ofGroup: (c, total) => `${c} of ${n(total, 'person', 'people')} in your group`,
    nobody: 'Nobody in your group has favorited this yet.',
    seeWho: (c, title) => `${title}: see who favorited it, ${n(c, 'person', 'people')}`,
    you: name => `${name} (you)`, pickCount: c => n(c, 'favorite', 'favorites'),
    addFav: 'Add to my favorites', removeFav: 'Remove from my favorites',
    invite: 'Invite', inviteMessage: 'Join our UP19 group to see who is going to which set', inviteCopied: 'Invite link copied',
    leave: 'Leave group', leaveSure: 'Tap again to leave', left: 'You left the group',
  },

  'pt-BR': {
    label: 'Português (BR)',
    dates: 'pt-BR',
    list: (a, b) => `${a} e ${b}`,
    minutes: 'min',
    language: 'Idioma',
    pageTitle: 'Horários do UP19',
    daysLabel: 'Dias do festival', stagesLabel: 'Palcos',
    loading: 'Carregando horários…',
    status: 'Horário da Bahia', statusOffline: 'Horário da Bahia, salvo offline',
    today: 'hoje', hasClashes: 'tem conflitos', clashesWithFavorite: 'bate com outro favorito',
    now: 'Agora', clash: 'Conflito',
    free: d => `${d} livre`, withoutSets: d => `${d} sem sets`,
    overlap: d => `${d} ao mesmo tempo`,
    dayClashes: c => `${n(c, 'conflito', 'conflitos')} nos seus favoritos neste dia`,

    onlyFavs: 'Só favoritos', openImport: 'Colar link', openShare: 'Compartilhar',
    close: 'Fechar', undo: 'Desfazer',

    clashesWith: (title, d) => `Bate com ${title}: ${d} ao mesmo tempo`,
    clashesWithMany: c => `Bate com ${c} dos seus favoritos`,
    removed: title => `${title} saiu dos favoritos`,
    storageBlocked: 'Este navegador bloqueia o armazenamento, então os favoritos não serão salvos',
    updated: 'Horários atualizados',

    loadFailed: 'Não foi possível carregar os horários. Conecte-se à internet e recarregue a página.',
    stagesOff: 'Todos os palcos estão desativados.', showStages: 'Mostrar todos os palcos',
    noFavs: (day, filtered) => `Nenhum favorito em ${day}${filtered ? ' nestes palcos' : ''}. Toque em um set para adicionar.`,
    showSets: 'Mostrar todos os sets',
    noSets: day => `Nenhum set em ${day} nestes palcos.`,

    shareTitle: 'Compartilhar favoritos',
    shareCount: c => `${n(c, 'set', 'sets')} nos seus favoritos, de todos os palcos e dias.`,
    yourName: 'Seu nome (opcional)', link: 'Link',
    shareHint: 'O link guarda uma cópia dos seus favoritos de agora. Se mudar algo, envie um novo.',
    copyLink: 'Copiar link', copied: 'Copiado', copyManually: 'Selecione o link acima para copiar', copyFromBar: 'Copie da barra de endereço',
    shareLink: 'Compartilhar link', shareEmpty: 'Toque em alguns sets antes de compartilhar',
    shareMessage: name => (name ? `Favoritos de ${name} no UP19` : 'Meus favoritos no UP19'),

    importTitle: 'Colar um link',
    importIntro: 'Recebeu os favoritos de alguém ou um convite de grupo? Cole o link ou a mensagem inteira com o link.',
    sharedLink: 'Link recebido', paste: 'Colar', seePicks: 'Abrir',
    importError: 'Não há um link compartilhado nesse texto. Copie o link completo, incluindo a parte depois do “#”.',

    picksFrom: name => (name ? `Favoritos de ${name}` : 'Favoritos compartilhados'),
    owned: 'Já está nos seus favoritos',
    clashesWithYour: titles => `Bate com ${titles}, dos seus favoritos`,
    noneKnown: 'Nenhum desses sets está na programação deste aparelho. Se ela estiver desatualizada, conecte-se à internet e abra o link de novo.',
    allOwned: c => (c === 1 ? 'Você já tem este set.' : `Você já tem todos os ${c} sets.`),
    summary: (c, mine) => `${n(c, 'set', 'sets')}${mine ? `, ${mine} já nos seus favoritos` : ''}. Adicionar nunca remove o que você já tem.`,
    skipped: c => (c === 1 ? '1 set foi ignorado porque não está nesta programação.' : `${c} sets foram ignorados porque não estão nesta programação.`),
    homeScreen: 'Usa a versão da tela de início? Os favoritos dela podem ser separados dos deste navegador. Copie este link e toque em “Colar link” lá. ',
    addSelected: c => (c ? `Adicionar selecionados (${c})` : 'Adicionar selecionados'), addAll: 'Adicionar todos aos favoritos',
    added: (c, clashes) => `${n(c, 'set adicionado', 'sets adicionados')} aos favoritos${clashes ? `. ${n(clashes, 'conflito', 'conflitos')} para resolver` : ''}`,
    emptyLink: 'Esse link não tem favoritos',

    joinTitle: 'Entrar no grupo',
    joinLoading: 'Procurando o grupo…',
    joinName: 'Seu nome ou apelido',
    joinPrivacy: 'Todo mundo que tem o link do grupo pode ver seu nome e seus favoritos.',
    joinWho: 'Já está na lista? Toque no seu nome, por exemplo se você entrou por outro navegador ou celular.',
    joinNameTaken: name => `${name} já está na lista. Se for você, toque no nome abaixo. Se não for, acrescente algo ao seu.`,
    joinNameMissing: 'Digite um nome primeiro',
    join: 'Entrar', joinAs: name => `Continuar como ${name}`,
    joinAsHint: name => `Seus favoritos daqui serão somados aos que ${name} já tem no grupo.`,
    joined: 'Você entrou. Seus favoritos agora ficam sincronizados com o grupo.',
    tryAgain: 'Tentar de novo',
    groupOffline: 'Sem conexão com o grupo agora. Tente de novo quando tiver sinal.',
    groupBadCode: 'Este link do grupo não funciona mais. Peça um novo.',
    groupFull: 'O grupo está cheio.',
    groupGone: 'Você não está mais no grupo. Seus favoritos continuam neste celular.',
    groupTitle: 'Favoritos do grupo', tabSets: 'Mais favoritados', tabPeople: 'Pessoas',
    groupButton: c => `Favoritos do grupo, ${n(c, 'pessoa', 'pessoas')}`,
    day: 'Dia', stage: 'Palco', allDays: 'Todos os dias', allStages: 'Todos os palcos',
    groupEmpty: 'Ninguém favoritou nenhum set aqui ainda.',
    groupUpdated: ago => `Atualizado ${ago}`, groupPending: 'Suas últimas mudanças serão enviadas quando houver sinal.',
    ofGroup: (c, total) => `${c} de ${n(total, 'pessoa', 'pessoas')} do seu grupo`,
    nobody: 'Ninguém do seu grupo favoritou este set ainda.',
    seeWho: (c, title) => `${title}: ver quem favoritou, ${n(c, 'pessoa', 'pessoas')}`,
    you: name => `${name} (você)`, pickCount: c => n(c, 'favorito', 'favoritos'),
    addFav: 'Adicionar aos favoritos', removeFav: 'Tirar dos favoritos',
    invite: 'Convidar', inviteMessage: 'Entre no nosso grupo do UP19 para ver quem vai em cada set', inviteCopied: 'Link do convite copiado',
    leave: 'Sair do grupo', leaveSure: 'Toque de novo para sair', left: 'Você saiu do grupo',
  },
};

// First visit: the phone's first preferred language that the app has.
export function detectLanguage(preferred = []) {
  for (const p of preferred) {
    const code = Object.keys(LANGUAGES).find(l => l.slice(0, 2) === p.slice(0, 2).toLowerCase());
    if (code) return code;
  }
  return DEFAULT_LANGUAGE;
}
