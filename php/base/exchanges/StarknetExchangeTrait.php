<?php

namespace ccxt\base\exchanges;

use BN\BN;
use ccxt\NotSupported;
use StarkNet\Crypto\Curve;
use StarkNet\Crypto\Key;
use StarkNet\Hash;
use StarkNet\TypedData;

trait StarknetExchangeTrait {

    public function retrieve_stark_account($signature, $accountClassHash, $accountProxyClassHash) {
        $privateKey = Key::ethSigToPrivate($signature);
        $publicKey = Key::getStarkKey($privateKey);
        $calldata = array(
            $accountClassHash,
            Hash::getSelectorFromName('initialize'),
            2,
            $publicKey,
            0,
        );

        $address = Hash::computeAddress(
            $accountProxyClassHash,
            $calldata,
            $publicKey
        );
        return array(
            'privateKey' => $privateKey,
            'publicKey' => $publicKey,
            'address' => $address,
        );
    }

    public function starknet_encode_structured_data($domain, $messageTypes, $messageData, $address) {
        if (count($messageTypes) > 1) {
            throw new NotSupported($this->id . ' starknetEncodeStructuredData only support single type');
        }
        $msgHash = TypedData::messageHash($domain, $messageTypes, $messageData, $address);
        return $msgHash;
    }

    public function starknet_sign($msg_hash, $pri) {
        // TODO: unify to ecdsa
        $signature = Curve::sign('0x' . $pri, $msg_hash);
        return $this->json($signature);
    }

    public function extended_starknet_sign($msg_hash, $pri) {
        $messageHash = $this->remove0x_prefix($msg_hash);
        $privateKey = '0x' . $this->remove0x_prefix($pri);
        $signature = Curve::sign($privateKey, $messageHash);
        return $this->json(array(
            (new BN($signature[0], 16))->toString(10),
            (new BN($signature[1], 16))->toString(10),
        ));
    }

    public function extended_starknet_get_selector_from_name($name) {
        return '0x' . Hash::getSelectorFromName($name);
    }

    public function extended_starknet_compute_poseidon_hash_on_elements($data) {
        return Hash::computePoseidonHashOnElements($data);
    }
}
