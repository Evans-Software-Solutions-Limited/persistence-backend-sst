import { useEffect } from "react";
const q = () => Object.fromEntries(new URLSearchParams(location.search));
export const useRouter = () => ({
  back() {},
  push() {},
  replace() {},
  canGoBack: () => true,
});
export const useLocalSearchParams = () => q();
export const useGlobalSearchParams = q;
export const useNavigation = () => ({ setOptions() {} });
export const useFocusEffect = (f) => useEffect(f, [f]);
export const usePathname = () => "/";
export const useSegments = () => [];
export const Redirect = () => null;
export const Link = () => null;
export const router = {};
export const Stack = () => null;
export const useIsFocused = () => true;
import React from "react";
export const NavigationContext = React.createContext(undefined);
