import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  DayDesk: {sample?:boolean; anchor?:number; date?:string; ledgerId?:number} | undefined;
  UseBook: {ledgerId?:number;txId?:number} | undefined;
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  CompanionBook: undefined;
  Assets: undefined;
  Plans: {initial?: 'installment' | 'subscription' | 'loan'} | undefined;
  Portfolio: undefined;
  Annual: undefined;
  Claims: undefined;
  Wishes: undefined;
  Memories: undefined;
  Templates: undefined;
  Budget: undefined;
  CategoryManage: undefined;
  LedgerManage: undefined;
  Recurring: undefined;
  Goals: undefined;
  Data: undefined;
  AccountDetail: { accountId: number };
  TxDetail: { txId: number };
};

export type TabParamList = {
  Explore: {target: 'demo'|'topup'|'change'|'entry'; id?:number; ledgerId?:number; nonce:number} | undefined;
  Home: undefined;
  Transactions: undefined;
  Stats: { focus: { id: number | null; name: string; branch: boolean; nonce: number; month: string; ledgerId: number | null } } | undefined;
  Settings: undefined;
};
