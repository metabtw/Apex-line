import type { RelationshipImpact } from './team.js';

interface PressOption {
  quote: string;
  effect: RelationshipImpact;
}

interface PressQuestion {
  prompt: string;
  options: readonly PressOption[];
}

export const pressQuestions: readonly PressQuestion[] = [
  {
    prompt: 'Bu sonucu nasıl değerlendiriyorsun?',
    options: [
      { quote: 'Sonuçta bütün ekibin payı var.', effect: { owner: 2, trust: 5, fans: 1 } },
      { quote: 'Bugün sürüşümle fark yarattım.', effect: { owner: 3, trust: -4, fans: 6 } },
      { quote: 'Eksiklerimizi açıkça konuşacağız.', effect: { owner: -3, trust: 2, fans: 4 } },
    ],
  },
  {
    prompt: 'Takımın bir sonraki adımı ne olmalı?',
    options: [
      { quote: 'Mühendislerle verileri inceleyeceğiz.', effect: { owner: 2, trust: 6, fans: -2 } },
      { quote: 'Takımdan daha hızlı bir araç istiyorum.', effect: { owner: 5, trust: -5, fans: 3 } },
      { quote: 'Taraftarın desteğiyle daha çok risk alacağız.', effect: { owner: -2, trust: 2, fans: 6 } },
    ],
  },
  {
    prompt: 'Sonraki yarış için mesajın ne?',
    options: [
      { quote: 'Takımın koyduğu hedefi geçeceğim.', effect: { owner: 6, trust: 2, fans: -2 } },
      { quote: 'Düzenli puan toplamak önceliğimiz.', effect: { owner: 3, trust: 4, fans: -1 } },
      { quote: 'İlk fırsatta atağa kalkacağım.', effect: { owner: -3, trust: -1, fans: 7 } },
    ],
  },
];

export interface PressAnswer {
  option: number;
  onCue: boolean;
  impact: RelationshipImpact;
}

export function pressImpact(answers: readonly PressAnswer[]): RelationshipImpact {
  return answers.reduce((total, { impact }) => ({
    owner: total.owner + impact.owner,
    trust: total.trust + impact.trust,
    fans: total.fans + impact.fans,
  }), { owner: 0, trust: 0, fans: 0 });
}
