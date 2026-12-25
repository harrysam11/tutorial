import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { createMigratingSecureStorage } from "./auth-storage";

/** Android SecureStore encrypts values using the Android Keystore system. */
export const nativeAuthStorage = createMigratingSecureStorage(
  {
    isAvailableAsync: () => SecureStore.isAvailableAsync(),
    getItemAsync: key => SecureStore.getItemAsync(key),
    setItemAsync: (key, value) => SecureStore.setItemAsync(key, value),
    deleteItemAsync: key => SecureStore.deleteItemAsync(key)
  },
  AsyncStorage
);
