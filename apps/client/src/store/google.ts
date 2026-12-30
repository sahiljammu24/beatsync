import { GOOGLE_CLIENT_ID, loadGoogle, signIn, signOut, type SignIn } from "@/lib/googleSignIn";
import { useMutation, useQuery } from "@tanstack/react-query";
import { create } from "zustand";

/** Only kept in this page's memory, so a refresh forgets it. */
export const useGoogleStore = create<{ account: SignIn | null }>(() => ({ account: null }));

const forget = (account: SignIn) => {
  if (useGoogleStore.getState().account === account) useGoogleStore.setState({ account: null });
};

export const signOutOfGoogle = () => {
  const { account } = useGoogleStore.getState();
  if (!account) return;
  signOut(account);
  forget(account);
};

/** Searching YouTube, its playlists and suggestions all use the person's own sign-in. */
export const useGoogleSignIn = () => {
  const account = useGoogleStore((state) => state.account);
  const google = useQuery({
    queryKey: ["google-sign-in"],
    queryFn: loadGoogle,
    enabled: !!GOOGLE_CLIENT_ID && !account,
    staleTime: Infinity,
    retry: 1,
  });
  const login = useMutation({
    mutationFn: async () => {
      if (!google.isSuccess) await google.refetch({ throwOnError: true });
      return signIn();
    },
    onSuccess: (signedIn) => {
      if (!signedIn) return;
      useGoogleStore.setState({ account: signedIn });
      setTimeout(() => forget(signedIn), signedIn.expiresAt - Date.now());
    },
  });
  return { account, login };
};
