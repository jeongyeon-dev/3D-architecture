package com.architecture.backend.realtime.objectSync.lock;

import java.util.UUID;

public record ObjectLockKey(
    Integer projectId,
    UUID objectId
) {
}
