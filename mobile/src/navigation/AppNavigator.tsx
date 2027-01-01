import CompanionBookScreen from '../pages/CompanionBookScreen';
import PlansScreen from '../pages/PlansScreen';
import PortfolioScreen from '../pages/PortfolioScreen';
import AnnualScreen from '../pages/AnnualScreen';
import ClaimsScreen from '../pages/ClaimsScreen';
import WishesScreen from '../pages/WishesScreen';
import MemoriesScreen from '../pages/MemoriesScreen';
import TemplatesScreen from '../pages/TemplatesScreen';
import React from 'react';
import { TabStrip } from './TabStrip';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { usePalette } from '../store/AppContext';
import { useMotion } from '../hooks/useMotion';
import HomeScreen from '../pages/HomeScreen';
import ExploreScreen from '../pages/ExploreScreen';
import TransactionsScreen from '../pages/TransactionsScreen';
import StatsScreen from '../pages/StatsScreen';
import AssetsScreen from '../pages/AssetsScreen';
import SettingsScreen from '../pages/SettingsScreen';
import BudgetScreen from '../pages/BudgetScreen';
import CategoryManageScreen from '../pages/CategoryManageScreen';
import LedgerManageScreen from '../pages/LedgerManageScreen';
import RecurringScreen from '../pages/RecurringScreen';
import GoalsScreen from '../pages/GoalsScreen';
import DataScreen from '../pages/DataScreen';
import TxDetailScreen from '../pages/TxDetailScreen';
import AccountDetailScreen from '../pages/AccountDetailScreen';
import type { RootStackParamList, TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function Tabs() {
  return <Tab.Navigator initialRouteName="Home" tabBar={props=><TabStrip {...props}/>} screenOptions={{headerShown:false}}>
    <Tab.Screen name="Home" component={HomeScreen}/>
    <Tab.Screen name="Transactions" component={TransactionsScreen}/>
    <Tab.Screen name="Explore" component={ExploreScreen}/>
    <Tab.Screen name="Stats" component={StatsScreen}/>
    <Tab.Screen name="Settings" component={SettingsScreen}/>
  </Tab.Navigator>;
}

export default function AppNavigator() {
  const p = usePalette();
  const motion = useMotion();
  return (
    <SafeAreaView style={{flex:1, backgroundColor:p.bg}}>
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: p.bg },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="Tabs" component={Tabs} />
      <Stack.Screen name="DayDesk" getComponent={()=>require('../pages/DayScreen').default}
        options={{animation:motion?'slide_from_right':'none'}}/>
      <Stack.Screen name="UseBook" getComponent={()=>require('../pages/UseScreen').default}
        options={{animation:motion?'slide_from_right':'none'}}/>
      <Stack.Screen name="TxDetail" component={TxDetailScreen} />
      <Stack.Screen name="AccountDetail" component={AccountDetailScreen} />
      <Stack.Screen name="Plans" component={PlansScreen} />
      <Stack.Screen name="Portfolio" component={PortfolioScreen} />
      <Stack.Screen name="Annual" component={AnnualScreen} />
      <Stack.Screen name="Claims" component={ClaimsScreen} />
      <Stack.Screen name="Wishes" component={WishesScreen} />
      <Stack.Screen name="Memories" component={MemoriesScreen} />
      <Stack.Screen name="Templates" component={TemplatesScreen} />
      <Stack.Screen name="CompanionBook" component={CompanionBookScreen} />
      <Stack.Screen name="Assets" component={AssetsScreen} />
      <Stack.Screen name="Budget" component={BudgetScreen} />
      <Stack.Screen name="CategoryManage" component={CategoryManageScreen} />
      <Stack.Screen name="LedgerManage" component={LedgerManageScreen} />
      <Stack.Screen name="Recurring" component={RecurringScreen} />
      <Stack.Screen name="Goals" component={GoalsScreen} />
      <Stack.Screen name="Data" component={DataScreen} />
    </Stack.Navigator>
    </SafeAreaView>
  );
}
