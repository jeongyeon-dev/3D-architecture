package com.architecture.backend.realtime.objectSync.lock;

import java.util.UUID;

public class ObjectLockDtos {
    public record ObjectLockArguments(
        Integer projectId,
        UUID objectId,
        Integer userId,
        String sessionId
    ) {
    }    
}
