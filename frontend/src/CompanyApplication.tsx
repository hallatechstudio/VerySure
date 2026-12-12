import React, { useState } from "react";
import { Text, View } from "react-native";
import { useStore } from "./store";
import { ReferencePictures, type ReferencePicture } from "./ReferencePictures";
import { ReportPhoto } from "./ReportPhoto";
import { Badge, Button, Field, S } from "./theme";
export function CompanyApplication() {
  const { state, user, request, busy } = useStore();
  const profile = state.manufacturers.find((item) => item.id === user?.id);
  const [name, setName] = useState(profile?.name || "");
  const [rc, setRc] = useState(profile?.rc || "");
  const [category, setCategory] = useState(profile?.category || "");
  const [pictures, setPictures] = useState<ReferencePicture[]>(
    (profile?.documentPhotoIds || []).map((id, i) => ({
      id,
      uri: profile?.documents?.[i] || "",
    })),
  );
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState("");
  if (!profile)
    return (
      <Text style={S.text}>
        Company profile unavailable. Refresh and try again.
      </Text>
    );
  const approved = profile.status === "approved";
  return (
    <View style={[S.card, { gap: 16 }]}>
      <Text style={S.h2}>Company application</Text>
      <Badge text={profile.status} />
      {!!profile.reason && (
        <Text style={S.text}>Review feedback: {profile.reason}</Text>
      )}
      {!!profile.approval && (
        <Text selectable style={S.small}>
          Approval: {profile.approval}
        </Text>
      )}
      <Field
        label="Registered company name"
        value={name}
        onChangeText={setName}
        editable={!approved}
      />
      <Field
        label="CAC / RC number"
        value={rc}
        onChangeText={setRc}
        editable={!approved}
      />
      <Field
        label="Product category"
        value={category}
        onChangeText={setCategory}
        editable={!approved}
      />
      <Text style={S.h3}>Supporting documents</Text>
      <Text style={S.small}>
        Upload clear pictures of registration and supporting documents. the certifying body
        can open them during review. Image files only.
      </Text>
      {approved ? (
        profile.documents?.map((uri) => (
          <ReportPhoto
            key={uri}
            uri={uri}
            product="company supporting document"
          />
        ))
      ) : (
        <ReferencePictures
          value={pictures}
          onChange={setPictures}
          onBusy={setUploading}
        />
      )}
      {!approved && (
        <Button
          title={
            profile.status === "rejected"
              ? "Correct & resubmit to the certifying body"
              : "Save & submit to the certifying body"
          }
          busy={busy}
          disabled={uploading}
          onPress={async () => {
            setFeedback("");
            try {
              await request("/api/manufacturer/application", "POST", {
                name,
                rc,
                category,
                documentPhotoIds: pictures.map((item) => item.id),
              });
              setFeedback(
                "Application submitted to the certifying body. Product access unlocks after approval.",
              );
            } catch (e) {
              setFeedback((e as Error).message);
            }
          }}
        />
      )}
      {!!feedback && (
        <Text accessibilityRole="alert" style={S.text}>
          {feedback}
        </Text>
      )}
    </View>
  );
}
